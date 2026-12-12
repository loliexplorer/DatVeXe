const pool = require("../config/db");

// 1. Tổng quan Dashboard Admin (Tổng hợp trực tiếp dữ liệu thực tế từ hệ thống)
const getOverview = async (req, res) => {
  try {
    const [[revenueSummary]] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM booking_db.bookings WHERE status != 'CANCELLED') AS total_bookings,
        (SELECT COUNT(*) FROM booking_db.tickets t JOIN booking_db.bookings b ON t.booking_id = b.id WHERE b.status != 'CANCELLED') AS total_tickets,
        (SELECT COALESCE(SUM(amount), 0) FROM payment_db.payments WHERE status IN ('SUCCESS', 'REFUNDED')) AS gross_revenue,
        (SELECT COALESCE(SUM(amount), 0) FROM payment_db.payments WHERE status = 'REFUNDED') AS total_refunds,
        (SELECT COALESCE(SUM(amount), 0) FROM payment_db.payments WHERE status = 'SUCCESS') AS net_revenue
    `);

    const [[operationsSummary]] = await pool.query(`
      SELECT
        COUNT(*) AS total_trips,
        COALESCE(ROUND(AVG((COALESCE(tk.sold, 0) / GREATEST(bus.total_seats, 1)) * 100), 2), 0) AS avg_occupancy_rate
      FROM trip_db.trips t
      JOIN trip_db.buses bus ON t.bus_id = bus.id
      LEFT JOIN (
        SELECT t2.trip_id, COUNT(*) AS sold
        FROM booking_db.tickets t2
        JOIN booking_db.bookings b ON t2.booking_id = b.id
        WHERE b.status != 'CANCELLED'
        GROUP BY t2.trip_id
      ) tk ON tk.trip_id = t.id
    `);

    const [[driverSummary]] = await pool.query(`
  SELECT
    (
      SELECT COUNT(*)
      FROM user_db.driver_profiles dp
      JOIN user_db.users u ON u.id = dp.user_id
      WHERE u.role_id = 3
        AND u.deleted_at IS NULL
        AND u.is_active = 1
        AND dp.status = 'ACTIVE'
    ) AS active_drivers,
    (SELECT COUNT(*) FROM dispatch_db.driver_assignments WHERE status = 'COMPLETED') AS completed_trips,
    (SELECT COALESCE(ROUND(AVG(rating), 2), 5.00) FROM trip_db.reviews) AS avg_driver_rating
`);

    return res.status(200).json({
      success: true,
      data: {
        revenue_summary: revenueSummary,
        operations_summary: operationsSummary,
        driver_summary: driverSummary,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy tổng quan thống kê: " + error.message,
    });
  }
};

// 2. Biểu đồ doanh thu theo ngày (Dữ liệu thực từ booking_db & payment_db)
const getRevenueChart = async (req, res) => {
  const { days = 7, from, to } = req.query;

  try {
    let whereClause = "";
    const params = [];

    if (from && to) {
      whereClause = "WHERE stat_date BETWEEN ? AND ?";
      params.push(from, to);
    } else {
      const limitDays = Math.min(Math.max(Number(days) || 7, 1), 90);
      whereClause =
        'WHERE stat_date >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL ? DAY), "%Y-%m-%d")';
      params.push(limitDays - 1);
    }

    const query = `
      SELECT
        stat_date,
        SUM(bookings_cnt) AS total_bookings,
        SUM(tickets_cnt) AS total_tickets,
        SUM(gross_rev) AS gross_revenue,
        SUM(refund_amt) AS refund_amount,
        SUM(net_rev) AS net_revenue
      FROM (
        SELECT
          DATE_FORMAT(b.created_at, '%Y-%m-%d') AS stat_date,
          COUNT(DISTINCT b.id) AS bookings_cnt,
          COUNT(t.id) AS tickets_cnt,
          0 AS gross_rev,
          0 AS refund_amt,
          0 AS net_rev
        FROM booking_db.bookings b
        LEFT JOIN booking_db.tickets t ON t.booking_id = b.id
        WHERE b.status != 'CANCELLED'
        GROUP BY DATE_FORMAT(b.created_at, '%Y-%m-%d')

        UNION ALL

        SELECT
          DATE_FORMAT(COALESCE(p.paid_at, p.created_at), '%Y-%m-%d') AS stat_date,
          0 AS bookings_cnt,
          0 AS tickets_cnt,
          SUM(CASE WHEN p.status IN ('SUCCESS', 'REFUNDED') THEN p.amount ELSE 0 END) AS gross_rev,
          SUM(CASE WHEN p.status = 'REFUNDED' THEN p.amount ELSE 0 END) AS refund_amt,
          SUM(CASE WHEN p.status = 'SUCCESS' THEN p.amount ELSE 0 END) AS net_rev
        FROM payment_db.payments p
        WHERE p.status IN ('SUCCESS', 'REFUNDED')
        GROUP BY DATE_FORMAT(COALESCE(p.paid_at, p.created_at), '%Y-%m-%d')
      ) daily
      ${whereClause}
      GROUP BY stat_date
      ORDER BY stat_date ASC
    `;

    const [rows] = await pool.query(query, params);
    return res.status(200).json({
      success: true,
      total_days: rows.length,
      data: rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy dữ liệu doanh thu: " + error.message,
    });
  }
};

// 3. Xếp hạng tuyến đường đông khách & tỷ lệ lấp đầy ghế (Dữ liệu thực từ trip_db, booking_db, payment_db)
const getTopRoutes = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        r.id,
        CONCAT(s1.city, ' (', s1.name, ') → ', s2.city, ' (', s2.name, ')') AS route_name,
        COUNT(t.id) AS total_trips,
        COALESCE(SUM(tk.sold), 0) AS seats_sold,
        COALESCE(SUM(bus.total_seats), 0) AS total_seats_capacity,
        COALESCE(ROUND((COALESCE(SUM(tk.sold), 0) / GREATEST(COALESCE(SUM(bus.total_seats), 0), 1)) * 100, 2), 0) AS occupancy_rate,
        COALESCE(SUM(rev.revenue), 0) AS total_revenue
      FROM trip_db.routes r
      JOIN trip_db.stations s1 ON r.origin_station_id = s1.id
      JOIN trip_db.stations s2 ON r.destination_station_id = s2.id
      LEFT JOIN trip_db.trips t ON t.route_id = r.id
      LEFT JOIN trip_db.buses bus ON t.bus_id = bus.id
      LEFT JOIN (
        SELECT tk_inner.trip_id, COUNT(*) AS sold
        FROM booking_db.tickets tk_inner
        JOIN booking_db.bookings b ON tk_inner.booking_id = b.id
        WHERE b.status != 'CANCELLED'
        GROUP BY tk_inner.trip_id
      ) tk ON tk.trip_id = t.id
      LEFT JOIN (
        SELECT b.trip_id, SUM(p.amount) AS revenue
        FROM payment_db.payments p
        JOIN booking_db.bookings b ON p.booking_id = b.id
        WHERE p.status = 'SUCCESS'
        GROUP BY b.trip_id
      ) rev ON rev.trip_id = t.id
      GROUP BY r.id, s1.city, s1.name, s2.city, s2.name
      ORDER BY total_revenue DESC, occupancy_rate DESC
    `);

    return res.status(200).json({
      success: true,
      total: rows.length,
      data: rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy thống kê tuyến đường: " + error.message,
    });
  }
};

// 4. Báo cáo hiệu suất tài xế (Dữ liệu thực từ user_db, dispatch_db, booking_db, trip_db)
const getDriverPerformance = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        u.id AS driver_id,
        u.full_name AS driver_name,
        COALESCE(da.completed_trips, 0) AS completed_trips,
        COALESCE(da.delayed_trips, 0) AS delayed_trips,
        COALESCE(pax.passengers_carried, 0) AS total_passengers_carried,
        COALESCE(rev.avg_rating, 5.00) AS avg_rating
      FROM user_db.users u
      JOIN user_db.driver_profiles dp ON u.id = dp.user_id
      LEFT JOIN (
        SELECT
          driver_id,
          SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_trips,
          SUM(CASE WHEN status = 'DELAYED' THEN 1 ELSE 0 END) AS delayed_trips
        FROM dispatch_db.driver_assignments
        GROUP BY driver_id
      ) da ON da.driver_id = u.id
      LEFT JOIN (
        SELECT
          tr.driver_id,
          COUNT(tk.id) AS passengers_carried
        FROM trip_db.trips tr
        JOIN booking_db.bookings b ON b.trip_id = tr.id AND b.status != 'CANCELLED'
        JOIN booking_db.tickets tk ON tk.booking_id = b.id
        GROUP BY tr.driver_id
      ) pax ON pax.driver_id = u.id
      LEFT JOIN (
        SELECT
          tr.driver_id,
          ROUND(AVG(rv.rating), 2) AS avg_rating
        FROM trip_db.trips tr
        JOIN trip_db.reviews rv ON rv.trip_id = tr.id
        GROUP BY tr.driver_id
      ) rev ON rev.driver_id = u.id
      WHERE u.role_id = 3 AND u.deleted_at IS NULL
      ORDER BY avg_rating DESC, completed_trips DESC, u.id ASC
    `);

    return res.status(200).json({
      success: true,
      total: rows.length,
      data: rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy báo cáo hiệu suất tài xế: " + error.message,
    });
  }
};

// 5. Ghi nhận sự kiện thống kê mới (Đặt vé / Hoàn tiền)
const recordEvent = async (req, res) => {
  const {
    event_type,
    stat_date,
    route_name,
    seats_count = 1,
    amount,
  } = req.body;

  if (!event_type || amount === undefined) {
    return res.status(400).json({
      success: false,
      message:
        "Vui lòng cung cấp event_type (BOOKING_PAID | BOOKING_REFUNDED) và amount!",
    });
  }

  const targetDate = stat_date || new Date().toISOString().slice(0, 10);
  const numAmount = Number(amount);
  const numSeats = Number(seats_count) || 1;
  const normalizedType = String(event_type).toUpperCase();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (normalizedType === "BOOKING_PAID") {
      await connection.execute(
        `INSERT INTO daily_revenue_stats (stat_date, total_bookings, total_tickets, gross_revenue, refund_amount, net_revenue)
         VALUES (?, 1, ?, ?, 0, ?)
         ON DUPLICATE KEY UPDATE
           total_bookings = total_bookings + 1,
           total_tickets = total_tickets + VALUES(total_tickets),
           gross_revenue = gross_revenue + VALUES(gross_revenue),
           net_revenue = net_revenue + VALUES(net_revenue)`,
        [targetDate, numSeats, numAmount, numAmount],
      );

      if (route_name) {
        await connection.execute(
          `UPDATE route_performance_stats
           SET seats_sold = seats_sold + ?,
               total_revenue = total_revenue + ?,
               occupancy_rate = LEAST(100.00, ROUND(((seats_sold + ?) / GREATEST(total_seats_capacity, 1)) * 100, 2))
           WHERE route_name = ?`,
          [numSeats, numAmount, numSeats, route_name],
        );
      }
    } else if (normalizedType === "BOOKING_REFUNDED") {
      await connection.execute(
        `INSERT INTO daily_revenue_stats (stat_date, total_bookings, total_tickets, gross_revenue, refund_amount, net_revenue)
         VALUES (?, 0, 0, 0, ?, ?)
         ON DUPLICATE KEY UPDATE
           refund_amount = refund_amount + VALUES(refund_amount),
           net_revenue = GREATEST(0, net_revenue - VALUES(refund_amount))`,
        [targetDate, numAmount, 0],
      );
    } else {
      await connection.rollback();
      return res.status(400).json({
        success: false,
        message: "event_type phải là BOOKING_PAID hoặc BOOKING_REFUNDED!",
      });
    }

    await connection.commit();
    const [updatedDay] = await pool.execute(
      "SELECT * FROM daily_revenue_stats WHERE stat_date = ?",
      [targetDate],
    );

    return res.status(200).json({
      success: true,
      message: `Đã ghi nhận sự kiện ${normalizedType} vào thống kê ngày ${targetDate}!`,
      data: updatedDay[0],
    });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi ghi nhận thống kê: " + error.message,
    });
  } finally {
    connection.release();
  }
};

module.exports = {
  getOverview,
  getRevenueChart,
  getTopRoutes,
  getDriverPerformance,
  recordEvent,
};
