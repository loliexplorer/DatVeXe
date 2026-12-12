const { pool } = require('../config/db');

const BOOKING_WINDOW_DAYS = 30;
const TURNAROUND_MINUTES = 90;
let generationInProgress = false;

function toSqlDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function toSqlDateTime(date) {
  return `${toSqlDate(date)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:00`;
}
function sqlDateOnly(value) {
  if (value instanceof Date) return toSqlDate(value);
  return String(value || '').slice(0, 10);
}
function parseWeekdays(value) {
  if (Array.isArray(value)) return [...new Set(value.map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return String(value || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
}

async function ensureScheduleSchema() {
  await pool.query(`CREATE TABLE IF NOT EXISTS trip_schedules (
    id INT AUTO_INCREMENT PRIMARY KEY,
    route_id INT NOT NULL,
    departure_time TIME NOT NULL,
    weekdays VARCHAR(20) NOT NULL DEFAULT '0,1,2,3,4,5,6',
    effective_from DATE NOT NULL,
    effective_until DATE NULL,
    bus_type ENUM('SEAT','SLEEPER','LIMOUSINE') NULL,
    price DECIMAL(10,2) NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_schedule_active_dates (is_active, effective_from, effective_until),
    CONSTRAINT fk_schedule_route FOREIGN KEY (route_id) REFERENCES routes(id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

  const [columns] = await pool.query(`SELECT COUNT(*) AS total FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trips' AND COLUMN_NAME = 'schedule_id'`);
  if (!Number(columns[0]?.total)) {
    await pool.query('ALTER TABLE trips ADD COLUMN schedule_id INT NULL AFTER driver_id');
  }
  const [indexes] = await pool.query(`SELECT COUNT(*) AS total FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trips' AND INDEX_NAME = 'uk_trip_schedule_departure'`);
  if (!Number(indexes[0]?.total)) {
    await pool.query('ALTER TABLE trips ADD UNIQUE KEY uk_trip_schedule_departure (schedule_id, departure_time)');
  }
  const [cancelReasonColumn] = await pool.query(`SELECT COUNT(*) AS total FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trips' AND COLUMN_NAME = 'cancel_reason'`);
  if (!Number(cancelReasonColumn[0]?.total)) await pool.query('ALTER TABLE trips ADD COLUMN cancel_reason VARCHAR(500) NULL');
  const [cancelledAtColumn] = await pool.query(`SELECT COUNT(*) AS total FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trips' AND COLUMN_NAME = 'cancelled_at'`);
  if (!Number(cancelledAtColumn[0]?.total)) await pool.query('ALTER TABLE trips ADD COLUMN cancelled_at DATETIME NULL');

  // Backfill các chuyến đã được sinh trước đây sang bảng điều phối để tài xế tiếp tục thấy lịch và gửi nhật ký.
  await pool.query(`INSERT INTO dispatch_db.driver_assignments
    (trip_id, driver_id, driver_name, bus_plate, route_name, shift_date, departure_time, status, notes)
    SELECT t.id, t.driver_id, COALESCE(u.full_name, 'Tài xế'), b.plate_number,
      CONCAT(origin.name, ' (', origin.city, ') → ', destination.name, ' (', destination.city, ')'),
      DATE(t.departure_time), DATE_FORMAT(t.departure_time, '%H:%i'),
      CASE t.status WHEN 'COMPLETED' THEN 'COMPLETED' WHEN 'CANCELLED' THEN 'CANCELLED'
        WHEN 'DEPARTED' THEN 'IN_PROGRESS' ELSE 'ASSIGNED' END,
      'Đồng bộ từ chuyến được sinh bởi lịch định kỳ'
    FROM trips t
    JOIN buses b ON b.id = t.bus_id
    JOIN routes r ON r.id = t.route_id
    JOIN stations origin ON origin.id = r.origin_station_id
    JOIN stations destination ON destination.id = r.destination_station_id
    LEFT JOIN user_db.users u ON u.id = t.driver_id
    LEFT JOIN dispatch_db.driver_assignments da ON da.trip_id = t.id
    WHERE t.schedule_id IS NOT NULL AND da.id IS NULL AND t.driver_id IS NOT NULL`);
}

async function findAvailablePair(connection, departure, arrival, busType) {
  const busParams = [];
  let busSql = `SELECT id, plate_number, bus_type FROM buses WHERE status = 'ACTIVE'`;
  if (busType) { busSql += ' AND bus_type = ?'; busParams.push(busType); }
  busSql += ' ORDER BY id ASC';
  const [buses] = await connection.query(busSql, busParams);
  const [drivers] = await connection.query(`
    SELECT u.id, u.full_name
    FROM user_db.driver_profiles dp
    JOIN user_db.users u ON u.id = dp.user_id
    JOIN user_db.roles r ON r.id = u.role_id
    WHERE dp.status = 'ACTIVE' AND u.is_active = 1 AND u.deleted_at IS NULL AND r.name = 'DRIVER'
    ORDER BY u.id ASC
  `);

  for (const bus of buses) {
    for (const driver of drivers) {
      const [conflicts] = await connection.query(`
        SELECT id FROM trips
        WHERE status <> 'CANCELLED'
          AND (bus_id = ? OR driver_id = ?)
          AND departure_time < DATE_ADD(?, INTERVAL ? MINUTE)
          AND arrival_time > DATE_SUB(?, INTERVAL ? MINUTE)
        LIMIT 1
      `, [bus.id, driver.id, arrival, TURNAROUND_MINUTES, departure, TURNAROUND_MINUTES]);
      if (!conflicts.length) return { bus, driver };
    }
  }
  return null;
}

async function generateUpcomingTrips() {
  if (generationInProgress) return { skipped: true, reason: 'generation_in_progress' };
  generationInProgress = true;
  let created = 0;
  let skipped = 0;
  const issues = [];
  try {
    const [schedules] = await pool.query(`SELECT s.*, r.estimated_hours, r.base_price,
        origin.name AS origin_station, origin.city AS origin_city,
        destination.name AS dest_station, destination.city AS dest_city
      FROM trip_schedules s JOIN routes r ON r.id = s.route_id
      JOIN stations origin ON origin.id = r.origin_station_id
      JOIN stations destination ON destination.id = r.destination_station_id
      WHERE s.is_active = 1 AND s.effective_from <= DATE_ADD(CURDATE(), INTERVAL 29 DAY)
        AND (s.effective_until IS NULL OR s.effective_until >= CURDATE())
      ORDER BY s.id ASC`);

    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    for (const schedule of schedules) {
      const weekdays = parseWeekdays(schedule.weekdays);
      const [hour, minute] = String(schedule.departure_time).split(':').map(Number);
      for (let offset = 0; offset < BOOKING_WINDOW_DAYS; offset += 1) {
        const departure = new Date(start);
        departure.setDate(start.getDate() + offset);
        if (toSqlDate(departure) < sqlDateOnly(schedule.effective_from)) continue;
        if (schedule.effective_until && toSqlDate(departure) > sqlDateOnly(schedule.effective_until)) continue;
        if (!weekdays.includes(departure.getDay())) continue;
        departure.setHours(hour, minute, 0, 0);
        if (departure <= now) continue;
        const departureSql = toSqlDateTime(departure);
        const [exists] = await pool.query('SELECT id FROM trips WHERE schedule_id = ? AND departure_time = ? LIMIT 1', [schedule.id, departureSql]);
        if (exists.length) continue;

        const arrival = new Date(departure.getTime() + Number(schedule.estimated_hours) * 60 * 60 * 1000);
        const arrivalSql = toSqlDateTime(arrival);
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          const pair = await findAvailablePair(connection, departureSql, arrivalSql, schedule.bus_type);
          if (!pair) {
            await connection.rollback();
            skipped += 1;
            issues.push({ schedule_id: schedule.id, departure_time: departureSql, reason: 'Không có xe và tài xế phù hợp hoặc bị trùng lịch.' });
            continue;
          }
          const tripPrice = Number(schedule.price || schedule.base_price);
          const [tripResult] = await connection.query(`INSERT INTO trips
            (route_id, bus_id, driver_id, schedule_id, departure_time, arrival_time, price, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')`,
          [schedule.route_id, pair.bus.id, pair.driver.id, schedule.id, departureSql, arrivalSql, tripPrice]);

          // Đồng bộ phân công sang dispatch_db để tài xế thấy chuyến và có thể gửi nhật ký hành trình.
          const tripId = tripResult.insertId;
          const [existingAssignment] = await connection.query(
            'SELECT id FROM dispatch_db.driver_assignments WHERE trip_id = ? LIMIT 1', [tripId]
          );
          if (!existingAssignment.length) {
            await connection.query(`INSERT INTO dispatch_db.driver_assignments
              (trip_id, driver_id, driver_name, bus_plate, route_name, shift_date, departure_time, status, notes)
              VALUES (?, ?, ?, ?, ?, DATE(?), ?, 'ASSIGNED', 'Tự động phân công từ lịch chạy')`,
            [tripId, pair.driver.id, pair.driver.full_name,
              pair.bus.plate_number,
              `${schedule.origin_station} (${schedule.origin_city}) → ${schedule.dest_station} (${schedule.dest_city})`,
              departureSql, String(schedule.departure_time).slice(0, 5)]);
          }
          await connection.commit();
          created += 1;
        } catch (error) {
          await connection.rollback();
          if (error.code !== 'ER_DUP_ENTRY') {
            skipped += 1;
            issues.push({ schedule_id: schedule.id, departure_time: departureSql, reason: error.message });
          }
        } finally {
          connection.release();
        }
      }
    }
    return { created, skipped, issues, window_days: BOOKING_WINDOW_DAYS };
  } finally {
    generationInProgress = false;
  }
}

async function listSchedules(req, res) {
  try {
    const [rows] = await pool.query(`SELECT s.id, s.route_id, s.departure_time, s.weekdays,
      s.effective_from, s.effective_until, s.bus_type, s.price, s.is_active,
      CONCAT(a.name, ' (', a.city, ') → ', b.name, ' (', b.city, ')') AS route_name,
      (SELECT COUNT(*) FROM trips t WHERE t.schedule_id = s.id AND t.departure_time >= NOW() AND t.status <> 'CANCELLED') AS upcoming_trips
      FROM trip_schedules s JOIN routes r ON r.id = s.route_id
      JOIN stations a ON a.id = r.origin_station_id JOIN stations b ON b.id = r.destination_station_id
      ORDER BY s.is_active DESC, s.id DESC`);
    res.json({ success: true, data: rows, booking_window_days: BOOKING_WINDOW_DAYS });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tải lịch chạy: ' + error.message });
  }
}

async function createSchedule(req, res) {
  try {
    const { route_id, departure_time, departure_times, weekdays, effective_from, effective_until, bus_type, price } = req.body;
    const times = [...new Set((Array.isArray(departure_times) ? departure_times : [departure_time])
      .map((value) => String(value || '').slice(0, 5)).filter(Boolean))].sort();
    const days = parseWeekdays(weekdays);
    if (!Number(route_id) || !times.length || times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) || !days.length || !/^\d{4}-\d{2}-\d{2}$/.test(String(effective_from || ''))) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn tuyến, ít nhất một giờ chạy hợp lệ, ngày trong tuần và ngày bắt đầu hợp lệ.' });
    }
    if (times.length > 12) return res.status(400).json({ success: false, message: 'Mỗi lịch chỉ được tạo tối đa 12 khung giờ khởi hành.' });
    if (effective_until && effective_until < effective_from) return res.status(400).json({ success: false, message: 'Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.' });
    if (effective_from > toSqlDate(new Date(Date.now() + (BOOKING_WINDOW_DAYS - 1) * 86400000))) {
      return res.status(400).json({ success: false, message: 'Ngày bắt đầu không được vượt quá cửa sổ lập lịch 30 ngày.' });
    }
    if (bus_type && !['SEAT', 'SLEEPER', 'LIMOUSINE'].includes(bus_type)) return res.status(400).json({ success: false, message: 'Loại xe không hợp lệ.' });
    if (price !== '' && price != null && (!Number.isFinite(Number(price)) || Number(price) < 0)) return res.status(400).json({ success: false, message: 'Giá vé phải là số không âm.' });
    const [route] = await pool.query('SELECT id FROM routes WHERE id = ?', [route_id]);
    if (!route.length) return res.status(404).json({ success: false, message: 'Tuyến xe không tồn tại.' });

    const connection = await pool.getConnection();
    const createdIds = [];
    try {
      await connection.beginTransaction();
      for (const time of times) {
        const [result] = await connection.query(`INSERT INTO trip_schedules
          (route_id, departure_time, weekdays, effective_from, effective_until, bus_type, price, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [route_id, `${time}:00`, days.join(','), effective_from, effective_until || null, bus_type || null, price === '' || price == null ? null : Number(price), req.user?.id || null]);
        createdIds.push(result.insertId);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    const generation = await generateUpcomingTrips();
    res.status(201).json({ success: true, message: `Đã tạo ${createdIds.length} lịch giờ chạy và sinh chuyến trong 30 ngày.`, ids: createdIds, generation });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể tạo lịch chạy: ' + error.message });
  }
}

async function updateSchedule(req, res) {
  try {
    const id = Number(req.params.id);
    const { is_active } = req.body;
    if (!Number.isInteger(id) || ![0, 1, true, false].includes(is_active)) return res.status(400).json({ success: false, message: 'Trạng thái lịch chạy không hợp lệ.' });
    const [result] = await pool.query('UPDATE trip_schedules SET is_active = ? WHERE id = ?', [is_active ? 1 : 0, id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Không tìm thấy lịch chạy.' });
    res.json({ success: true, message: is_active ? 'Đã kích hoạt lịch chạy.' : 'Đã tạm dừng lịch chạy.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể cập nhật lịch chạy: ' + error.message });
  }
}

async function listGeneratedTrips(req, res) {
  try {
    const date = String(req.query.date || '').slice(0, 10);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, message: 'Ngày lọc không hợp lệ.' });
    }
    const params = [];
    let dateClause = '';
    if (date) { dateClause = 'AND DATE(t.departure_time) = ?'; params.push(date); }
    const [rows] = await pool.query(`SELECT t.id, t.schedule_id, t.departure_time AS departure,
        t.arrival_time AS arrival, t.price, t.status, b.plate_number AS bus_plate,
        COALESCE(u.full_name, 'Chưa phân công') AS driver_name,
        CONCAT(origin.name, ' (', origin.city, ') → ', destination.name, ' (', destination.city, ')') AS route_name,
        (SELECT COUNT(*) FROM booking_db.bookings bk WHERE bk.trip_id = t.id AND bk.status <> 'CANCELLED') AS booking_count
      FROM trips t
      JOIN routes r ON r.id = t.route_id
      JOIN stations origin ON origin.id = r.origin_station_id
      JOIN stations destination ON destination.id = r.destination_station_id
      JOIN buses b ON b.id = t.bus_id
      LEFT JOIN user_db.users u ON u.id = t.driver_id
      WHERE t.schedule_id IS NOT NULL ${dateClause}
      ORDER BY t.departure_time ASC`, params);
    return res.json({ success: true, data: rows, date: date || null });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Không thể tải chuyến đã sinh: ' + error.message });
  }
}

async function cancelGeneratedTrip(req, res) {
  const tripId = Number(req.params.id);
  const reason = String(req.body?.reason || 'Admin hủy chuyến').slice(0, 500);
  if (!Number.isInteger(tripId) || tripId <= 0) return res.status(400).json({ success: false, message: 'Mã chuyến không hợp lệ.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query('SELECT id, status, departure_time FROM trips WHERE id = ? AND schedule_id IS NOT NULL FOR UPDATE', [tripId]);
    if (!rows.length) { await connection.rollback(); return res.status(404).json({ success: false, message: 'Không tìm thấy chuyến được sinh từ lịch.' }); }
    const trip = rows[0];
    if (['CANCELLED', 'COMPLETED', 'DEPARTED'].includes(String(trip.status).toUpperCase()) || new Date(trip.departure_time) <= new Date()) {
      await connection.rollback();
      return res.status(409).json({ success: false, message: 'Chuyến đã đến giờ khởi hành, đã khởi hành, hoàn thành hoặc đã hủy nên không thể hủy tại đây.' });
    }
    const [bookings] = await connection.query("SELECT COUNT(*) AS total FROM booking_db.bookings WHERE trip_id = ? AND status <> 'CANCELLED'", [tripId]);
    await connection.query("UPDATE trips SET status = 'CANCELLED', cancel_reason = ?, cancelled_at = NOW() WHERE id = ?", [reason, tripId]);
    await connection.query("UPDATE dispatch_db.driver_assignments SET status = 'CANCELLED', notes = CONCAT(COALESCE(notes, ''), ?) WHERE trip_id = ? AND status NOT IN ('COMPLETED','CANCELLED')", [`\n[HỦY CHUYẾN] ${reason}`, tripId]);
    await connection.commit();
    return res.json({ success: true, message: 'Đã hủy chuyến. Các chuyến khác trong lịch định kỳ vẫn được giữ nguyên.', data: { trip_id: tripId, active_bookings: Number(bookings[0]?.total || 0), booking_action_required: Number(bookings[0]?.total || 0) > 0 } });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({ success: false, message: 'Không thể hủy chuyến: ' + error.message });
  } finally { connection.release(); }
}

async function generateNow(req, res) {
  try {
    const result = await generateUpcomingTrips();
    res.json({ success: true, message: `Đã sinh ${result.created || 0} chuyến trong phạm vi 30 ngày.`, data: result });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không thể sinh chuyến tự động: ' + error.message });
  }
}

module.exports = { ensureScheduleSchema, generateUpcomingTrips, listSchedules, listGeneratedTrips, cancelGeneratedTrip, createSchedule, updateSchedule, generateNow, BOOKING_WINDOW_DAYS };
