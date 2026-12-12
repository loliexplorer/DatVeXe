const pool = require("../config/db");

async function getAdminDashboard(req, res) {
  try {
    const period = req.query.period === "quarter" ? "quarter" : "month";

    let startDate;

    if (period === "quarter") {
      startDate = `DATE_FORMAT(
    DATE_SUB(
      CURDATE(),
      INTERVAL (
        MONTH(CURDATE())
        - (QUARTER(CURDATE()) - 1) * 3
        - 1
      ) MONTH
    ),
    '%Y-%m-01'
  )`;
    } else {
      startDate = `DATE_FORMAT(CURDATE(), '%Y-%m-01')`;
    }

    const [[userStats]] = await pool.query(`
      SELECT
        COUNT(*) AS totalUsers,
        SUM(CASE WHEN role_id = 3 THEN 1 ELSE 0 END) AS totalDrivers
      FROM user_db.users
      WHERE deleted_at IS NULL
    `);

    const [[driverStats]] = await pool.query(`
  SELECT COUNT(*) AS activeDrivers
  FROM user_db.driver_profiles dp
  JOIN user_db.users u ON u.id = dp.user_id
  WHERE u.role_id = 3
    AND u.deleted_at IS NULL
    AND u.is_active = 1
    AND dp.status = 'ACTIVE'
`);

    const [[tripStats]] = await pool.query(`
      SELECT
        COUNT(*) totalTrips,
        SUM(CASE WHEN status = 'SCHEDULED' THEN 1 ELSE 0 END) scheduledTrips
      FROM trip_db.trips
      WHERE departure_time >= ${startDate}
        AND departure_time <= NOW()
    `);

    const [[bookingStats]] = await pool.query(`
      SELECT
        COUNT(*) totalBookings,
        SUM(CASE WHEN status = 'CONFIRMED' THEN 1 ELSE 0 END) confirmedBookings
      FROM booking_db.bookings
      WHERE created_at >= ${startDate}
        AND created_at <= NOW()
    `);

    const [[paymentStats]] = await pool.query(`
      SELECT
        COALESCE(SUM(amount), 0) totalRevenue,
        COUNT(*) successfulPayments
      FROM payment_db.payments
      WHERE status = 'SUCCESS'
        AND paid_at >= ${startDate}
        AND paid_at <= NOW()
    `);

    const [revenue] = await pool.query(`
      SELECT DATE_FORMAT(paid_at, '%Y-%m') month,
        SUM(amount) revenue
      FROM payment_db.payments
      WHERE status = 'SUCCESS'
        AND paid_at >= DATE_FORMAT(
          DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m-01'
        )
      GROUP BY DATE_FORMAT(paid_at, '%Y-%m')
      ORDER BY month
    `);

    const [bookings] = await pool.query(`
      SELECT DATE_FORMAT(created_at, '%Y-%m') month,
        COUNT(*) totalBookings
      FROM booking_db.bookings
      WHERE created_at >= DATE_FORMAT(
        DATE_SUB(CURDATE(), INTERVAL 5 MONTH), '%Y-%m-01'
      )
      GROUP BY DATE_FORMAT(created_at, '%Y-%m')
      ORDER BY month
    `);

    const [users] = await pool.query(`
      SELECT r.name role, COUNT(u.id) total
      FROM user_db.roles r
      LEFT JOIN user_db.users u
        ON u.role_id = r.id
        AND u.deleted_at IS NULL
      GROUP BY r.id, r.name
    `);

    const [popularRoutes] = await pool.query(`
      SELECT s1.name origin, s2.name destination,
        COUNT(b.id) totalBookings
      FROM booking_db.bookings b
      JOIN trip_db.trips t ON b.trip_id = t.id
      JOIN trip_db.routes r ON t.route_id = r.id
      JOIN trip_db.stations s1 ON r.origin_station_id = s1.id
      JOIN trip_db.stations s2 ON r.destination_station_id = s2.id
      GROUP BY r.id, s1.name, s2.name
      ORDER BY totalBookings DESC
      LIMIT 5
    `);

    return res.json({
      status: "success",
      success: true,
      message: "Lấy dữ liệu Dashboard thành công",
      overview: {
        ...userStats,
        ...driverStats,
        ...tripStats,
        ...bookingStats,
        ...paymentStats,
      },
      charts: {
        revenue,
        bookings,
        users,
        popularRoutes,
      },
    });
  } catch (e) {
    console.error("getAdminDashboard:", e);
    return res.status(500).json({
      status: "error",
      success: false,
      message: "Không thể lấy dữ liệu Dashboard: " + e.message,
    });
  }
}

module.exports = { getAdminDashboard };
