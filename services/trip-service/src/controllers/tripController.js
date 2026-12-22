const { pool } = require('../config/db');

const BOOKING_SERVICE_URL = process.env.BOOKING_SERVICE_URL || 'http://localhost:5003';

// Helper đồng bộ danh sách ghế đã bán / đang giữ chỗ trực tiếp từ booking-service
async function fetchOccupiedSeats(tripId) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    const resp = await fetch(`${BOOKING_SERVICE_URL}/api/bookings/trips/${tripId}/occupied-seats`, {
      headers: { 'x-internal-key': process.env.INTERNAL_SERVICE_KEY || 'EcoBusInternalServiceSecret2026!@' },
      signal: controller.signal
    });
    clearTimeout(timeout);
    if (!resp.ok) {
      console.warn(`⚠️ [trip-service] occupied-seats sync failed for trip #${tripId}: HTTP ${resp.status}`);
      return [];
    }
    const json = await resp.json();
    return json?.data?.occupied_seats || [];
  } catch (err) {
    clearTimeout(timeout);
    console.warn(`⚠️ [trip-service] occupied-seats sync error for trip #${tripId}:`, err.message);
    return [];
  }
}

// 1. [GET] /api/trips - Tìm kiếm và lọc danh sách chuyến xe
async function searchTrips(req, res) {
  try {
    const { origin, destination, date, bus_type, time_filter, sort_by } = req.query;

    let query = `
      SELECT t.id, t.departure_time, t.arrival_time, t.price, t.status,
             r.distance_km, r.estimated_hours,
             s1.name as origin_station, s1.city as origin_city,
             s2.name as dest_station, s2.city as destination_city,
             b.plate_number, b.bus_type, b.floor_count, b.total_seats,
             COALESCE(AVG(rev.rating), 0) as rating,
             COUNT(rev.id) as reviews_count
      FROM trips t
      JOIN routes r ON t.route_id = r.id
      JOIN stations s1 ON r.origin_station_id = s1.id
      JOIN stations s2 ON r.destination_station_id = s2.id
      JOIN buses b ON t.bus_id = b.id
      LEFT JOIN reviews rev ON t.id = rev.trip_id
      WHERE t.status = 'SCHEDULED' AND t.departure_time > NOW()
    `;
    const params = [];

    // Lọc theo Điểm đi (thành phố hoặc bến)
    if (origin) {
      query += ` AND (s1.city LIKE ? OR s1.name LIKE ?)`;
      params.push(`%${origin.trim()}%`, `%${origin.trim()}%`);
    }

    // Lọc theo Điểm đến
    if (destination) {
      query += ` AND (s2.city LIKE ? OR s2.name LIKE ?)`;
      params.push(`%${destination.trim()}%`, `%${destination.trim()}%`);
    }

    // Lọc theo Ngày khởi hành (YYYY-MM-DD); giá trị sai định dạng thì bỏ qua
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(String(date).trim())) {
      query += ` AND DATE(t.departure_time) = ?`;
      params.push(String(date).trim());
    }

    // Lọc theo Loại xe
    if (bus_type && bus_type !== 'ALL') {
      query += ` AND b.bus_type = ?`;
      params.push(bus_type.toUpperCase().trim());
    }

    // Lọc theo Khung giờ đi (Sáng: 00:00 - 12:00, Chiều/Tối: 12:00 - 24:00)
    if (time_filter === 'MORNING') {
      query += ` AND HOUR(t.departure_time) < 12`;
    } else if (time_filter === 'AFTERNOON') {
      query += ` AND HOUR(t.departure_time) >= 12`;
    }

    query += ` GROUP BY t.id, r.id, s1.id, s2.id, b.id`;

    // Sắp xếp
    if (sort_by === 'PRICE_ASC') {
      query += ` ORDER BY t.price ASC`;
    } else if (sort_by === 'PRICE_DESC') {
      query += ` ORDER BY t.price DESC`;
    } else if (sort_by === 'TIME_ASC') {
      query += ` ORDER BY t.departure_time ASC`;
    } else if (sort_by === 'RATING_DESC') {
      query += ` ORDER BY rating DESC`;
    } else {
      query += ` ORDER BY t.departure_time ASC`;
    }

    const [trips] = await pool.query(query, params);

    // Chuẩn hóa định dạng hiển thị & đồng bộ ghế thực tế từ booking-service
    const formattedTrips = await Promise.all(trips.map(async (t) => {
      const depDate = new Date(t.departure_time);
      const arrDate = new Date(t.arrival_time);

      const depHour = depDate.getHours().toString().padStart(2, '0');
      const depMin = depDate.getMinutes().toString().padStart(2, '0');
      const arrHour = arrDate.getHours().toString().padStart(2, '0');
      const arrMin = arrDate.getMinutes().toString().padStart(2, '0');

      let busTypeName = 'Xe Giường nằm 20 chỗ';
      if (t.bus_type === 'LIMOUSINE') {
        busTypeName = 'Limousine 12 chỗ cao cấp';
      } else if (t.bus_type === 'SEAT') {
        busTypeName = 'Xe Ghế ngồi tiêu chuẩn';
      }

      const occupiedSeats = await fetchOccupiedSeats(t.id);

      return {
        id: t.id,
        bus_name: t.bus_type === 'LIMOUSINE' ? 'Sa Pa Luxury Limousine' : 'GreenC Express VIP',
        bus_type: t.bus_type,
        bus_type_name: busTypeName,
        plate_number: t.plate_number,
        origin_city: t.origin_city,
        origin_station: t.origin_station,
        destination_city: t.destination_city,
        dest_station: t.dest_station,
        departure_time: `${depHour}:${depMin}`,
        arrival_time: `${arrHour}:${arrMin}`,
        departure_full: t.departure_time,
        arrival_full: t.arrival_time,
        duration: `${Math.floor(t.estimated_hours)}h ${Math.round((t.estimated_hours % 1) * 60)}m`,
        distance_km: t.distance_km,
        price: parseFloat(t.price),
        total_seats: t.total_seats,
        floor_count: t.floor_count,
        available_seats: Math.max(0, t.total_seats - occupiedSeats.length),
        booked_seats: occupiedSeats,
        rating: parseFloat(parseFloat(t.rating).toFixed(1)),
        reviews_count: parseInt(t.reviews_count, 10) || 0,
        amenities: t.bus_type === 'LIMOUSINE' 
          ? ['Ghế massage', 'Màn hình riêng', 'Wifi tốc độ cao', 'Đón trả tận nơi']
          : ['Wifi miễn phí', 'Nước suối & Khăn lạnh', 'Cổng sạc USB', 'Chăn ấm'],
        status: t.status
      };
    }));

    return res.status(200).json({
      success: true,
      total: formattedTrips.length,
      data: formattedTrips
    });
  } catch (error) {
    console.error('Lỗi searchTrips:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi tìm kiếm chuyến xe.'
    });
  }
}

// 2. [GET] /api/trips/:id - Lấy chi tiết 1 chuyến xe
async function getTripById(req, res) {
  try {
    const tripId = parseInt(req.params.id, 10);

    const [rows] = await pool.query(`
      SELECT t.id, t.departure_time, t.arrival_time, t.price, t.status,
             r.distance_km, r.estimated_hours,
             s1.name as origin_station, s1.city as origin_city,
             s2.name as dest_station, s2.city as destination_city,
             b.plate_number, b.bus_type, b.floor_count, b.total_seats
      FROM trips t
      JOIN routes r ON t.route_id = r.id
      JOIN stations s1 ON r.origin_station_id = s1.id
      JOIN stations s2 ON r.destination_station_id = s2.id
      JOIN buses b ON t.bus_id = b.id
      WHERE t.id = ? LIMIT 1
    `, [tripId]);

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy chuyến xe!'
      });
    }

    return res.status(200).json({
      success: true,
      data: rows[0]
    });
  } catch (error) {
    console.error('Lỗi getTripById:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi lấy chi tiết chuyến xe.'
    });
  }
}

// 3. [GET] /api/trips/:id/seats - Lấy sơ đồ ghế và trạng thái còn/hết của chuyến
async function getTripSeats(req, res) {
  try {
    const tripId = parseInt(req.params.id, 10);

    // Lấy bus_id của chuyến
    const [tripRows] = await pool.query('SELECT bus_id FROM trips WHERE id = ? LIMIT 1', [tripId]);
    if (tripRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Chuyến xe không tồn tại!' });
    }

    const busId = tripRows[0].bus_id;

    // Lấy toàn bộ cấu hình ghế của xe
    const [seats] = await pool.query(
      'SELECT id, seat_code, floor_number, seat_type, row_position, position_index FROM seats WHERE bus_id = ? ORDER BY floor_number ASC, FIELD(row_position, \'LEFT\', \'CENTER\', \'RIGHT\'), position_index ASC',
      [busId]
    );

    // Đồng bộ danh sách ghế thực tế đã bán / đang giữ chỗ từ booking-service
    const occupiedSeats = await fetchOccupiedSeats(tripId);

    const formattedSeats = seats.map(s => ({
      id: s.id,
      seat_code: s.seat_code,
      floor_number: s.floor_number,
      seat_type: s.seat_type,
      row_position: s.row_position || 'LEFT',
      position_index: Number(s.position_index || 1),
      is_booked: occupiedSeats.includes(s.seat_code)
    }));

    return res.status(200).json({
      success: true,
      data: {
        trip_id: tripId,
        total_seats: formattedSeats.length,
        booked_seats: occupiedSeats,
        seats: formattedSeats
      }
    });
  } catch (error) {
    console.error('Lỗi getTripSeats:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi lấy sơ đồ ghế.'
    });
  }
}

const STATION_COORDS = [
  { match: 'Mỹ Đình', coords: [21.0285, 105.7780] },
  { match: 'Hà Nội', coords: [21.0285, 105.7780] },
  { match: 'Sa Pa', coords: [22.3364, 103.8438] },
  { match: 'Lào Cai', coords: [22.3364, 103.8438] },
  { match: 'Miền Đông', coords: [10.8142, 106.7112] },
  { match: 'Hồ Chí Minh', coords: [10.8142, 106.7112] },
  { match: 'Đà Lạt', coords: [11.9404, 108.4583] },
  { match: 'Lâm Đồng', coords: [11.9404, 108.4583] },
  { match: 'Hải Phòng', coords: [20.8449, 106.6881] },
  { match: 'Đà Nẵng', coords: [16.0544, 108.2022] }
];

function resolveStationCoords(stationName, cityName, fallback) {
  const hay = `${stationName || ''} ${cityName || ''}`.toLowerCase();
  const hit = STATION_COORDS.find(item => hay.includes(item.match.toLowerCase()));
  return hit ? hit.coords : fallback;
}

// 4. [GET] /api/trips/:id/tracking - Tọa độ GPS & Lộ trình xe theo thời gian thực (Leaflet Map)
async function getTripTracking(req, res) {
  try {
    const tripId = parseInt(req.params.id, 10);
    if (!Number.isInteger(tripId) || tripId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Mã chuyến xe không hợp lệ!'
      });
    }

    const [tripRows] = await pool.query(
      `SELECT t.id, t.status, t.departure_time, t.arrival_time,
              r.distance_km,
              s1.name AS origin_station, s1.city AS origin_city,
              s2.name AS dest_station, s2.city AS dest_city,
              b.plate_number
       FROM trips t
       JOIN routes r ON t.route_id = r.id
       JOIN stations s1 ON r.origin_station_id = s1.id
       JOIN stations s2 ON r.destination_station_id = s2.id
       JOIN buses b ON t.bus_id = b.id
       WHERE t.id = ?
       LIMIT 1`,
      [tripId]
    );

    const trip = tripRows[0] || null;
    const originName = trip ? `${trip.origin_station} (${trip.origin_city})` : 'Bến xe Mỹ Đình (Hà Nội)';
    const destName = trip ? `${trip.dest_station} (${trip.dest_city})` : 'Bến xe Sa Pa (Lào Cai)';
    const originCoord = resolveStationCoords(trip?.origin_station, trip?.origin_city, [21.0285, 105.7780]);
    const destCoord = resolveStationCoords(trip?.dest_station, trip?.dest_city, [22.3364, 103.8438]);

    let liveRow = null;
    try {
      const [liveRows] = await pool.query(
        'SELECT trip_id, driver_id, latitude, longitude, speed_kmh, heading, updated_at FROM trip_live_locations WHERE trip_id = ? LIMIT 1',
        [tripId]
      );
      liveRow = liveRows[0] || null;
    } catch {
      liveRow = null;
    }

    const hasLiveGps = Boolean(liveRow);
    const trackingData = {
      trip_id: tripId,
      plate_number: trip?.plate_number || '29B-998.88',
      status: hasLiveGps ? 'EN_ROUTE' : (trip?.status || 'SCHEDULED'),
      status_text: hasLiveGps ? 'Đang phát GPS trực tiếp từ tài xế' : 'Chưa có tín hiệu GPS trực tiếp từ tài xế',
      has_live_gps: hasLiveGps,
      speed_kmh: hasLiveGps ? Number(liveRow.speed_kmh || 0) : 0,
      current_location: hasLiveGps
        ? {
            name: 'Vị trí GPS trực tiếp từ tài xế',
            lat: Number(liveRow.latitude),
            lng: Number(liveRow.longitude),
            heading: liveRow.heading !== null ? Number(liveRow.heading) : null,
            updated_at: liveRow.updated_at
          }
        : {
            name: originName,
            lat: originCoord[0],
            lng: originCoord[1],
            heading: null,
            updated_at: null
          },
      route: {
        origin: {
          name: originName,
          lat: originCoord[0],
          lng: originCoord[1]
        },
        destination: {
          name: destName,
          lat: destCoord[0],
          lng: destCoord[1]
        },
        remaining_km: trip ? Math.round(Number(trip.distance_km || 315)) : 315,
        estimated_arrival: trip?.arrival_time || 'Theo lịch trình'
      }
    };

    return res.status(200).json({
      success: true,
      data: trackingData
    });
  } catch (error) {
    console.error('Lỗi getTripTracking:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi lấy tọa độ hành trình xe.'
    });
  }
}

// 4b. [PUT] /api/trips/:id/tracking - Tài xế / Admin cập nhật tọa độ GPS trực tiếp của chuyến xe
async function updateTripTracking(req, res) {
  try {
    const tripId = parseInt(req.params.id, 10);
    const { latitude, longitude, speed_kmh = 0, heading = null } = req.body;

    if (!Number.isInteger(tripId) || tripId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Mã chuyến xe không hợp lệ!'
      });
    }

    const lat = Number(latitude);
    const lng = Number(longitude);
    const speed = Math.max(0, Number(speed_kmh) || 0);
    const headVal = heading !== null && heading !== undefined && Number.isFinite(Number(heading)) ? Number(heading) : null;

    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return res.status(400).json({
        success: false,
        message: 'Tọa độ GPS (latitude, longitude) không hợp lệ!'
      });
    }

    const [trips] = await pool.query('SELECT id FROM trips WHERE id = ? LIMIT 1', [tripId]);
    if (trips.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy chuyến xe cần cập nhật GPS!'
      });
    }

    await pool.query(
      `INSERT INTO trip_live_locations (trip_id, driver_id, latitude, longitude, speed_kmh, heading, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         driver_id = VALUES(driver_id),
         latitude = VALUES(latitude),
         longitude = VALUES(longitude),
         speed_kmh = VALUES(speed_kmh),
         heading = VALUES(heading),
         updated_at = NOW()`,
      [tripId, req.user?.id || null, lat, lng, speed, headVal]
    );

    return res.status(200).json({
      success: true,
      message: 'Cập nhật tọa độ GPS thành công!',
      data: {
        trip_id: tripId,
        driver_id: req.user?.id || null,
        latitude: lat,
        longitude: lng,
        speed_kmh: speed,
        heading: headVal,
        updated_at: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('Lỗi updateTripTracking:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi cập nhật tọa độ GPS: ' + error.message
    });
  }
}

// 5. [POST] /api/admin/trips - (Admin) Thêm lịch trình chuyến xe mới
async function createTrip(req, res) {
  try {
    const { route_id, bus_id, driver_id, departure_time, arrival_time, price } = req.body;

    if (!route_id || !bus_id || !driver_id || !departure_time || !arrival_time || !price) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng điền đầy đủ: Tuyến đường, Xe, Tài xế, Giờ khởi hành, Giờ đến và Giá vé!'
      });
    }

    const [result] = await pool.query(
      `INSERT INTO trips (route_id, bus_id, driver_id, departure_time, arrival_time, price, status)
       VALUES (?, ?, ?, ?, ?, ?, 'SCHEDULED')`,
      [route_id, bus_id, driver_id, departure_time, arrival_time, price]
    );

    return res.status(201).json({
      success: true,
      message: 'Thêm chuyến xe mới thành công!',
      data: {
        id: result.insertId,
        route_id,
        bus_id,
        driver_id,
        departure_time,
        arrival_time,
        price
      }
    });
  } catch (error) {
    console.error('Lỗi createTrip:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi thêm chuyến xe.'
    });
  }
}

// 6. [PUT] /api/admin/trips/:id - (Admin) Cập nhật chuyến xe
async function updateTrip(req, res) {
  try {
    const tripId = parseInt(req.params.id, 10);
    const { route_id, bus_id, driver_id, departure_time, arrival_time, price, status } = req.body;
    if (!Number.isInteger(tripId) || tripId <= 0) {
      return res.status(400).json({ success: false, message: 'Mã chuyến xe không hợp lệ.' });
    }
    if (departure_time && arrival_time && new Date(arrival_time) <= new Date(departure_time)) {
      return res.status(400).json({ success: false, message: 'Thời gian đến phải sau thời gian khởi hành.' });
    }

    await pool.query(
      `UPDATE trips
       SET route_id = COALESCE(?, route_id),
           bus_id = COALESCE(?, bus_id),
           driver_id = COALESCE(?, driver_id),
           departure_time = COALESCE(?, departure_time),
           arrival_time = COALESCE(?, arrival_time),
           price = COALESCE(?, price),
           status = COALESCE(?, status)
       WHERE id = ?`,
      [route_id || null, bus_id || null, driver_id === undefined ? null : (driver_id || null), departure_time || null, arrival_time || null, price ?? null, status || null, tripId]
    );

    return res.status(200).json({
      success: true,
      message: 'Cập nhật chuyến xe thành công!'
    });
  } catch (error) {
    console.error('Lỗi updateTrip:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi cập nhật chuyến xe.'
    });
  }
}

// Đổi trạng thái chuyến và đồng bộ ca của tài xế trong cùng transaction:
// hủy chuyến -> hủy ca; khôi phục chuyến về SCHEDULED -> mở lại ca của tài xế đang được gán.
// Trả về false nếu không tìm thấy chuyến.
async function setTripStatusWithAssignment(tripId, status) {
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.query('SELECT status FROM trips WHERE id = ? FOR UPDATE', [tripId]);
    if (!rows.length) {
      await connection.rollback();
      return false;
    }
    await connection.query('UPDATE trips SET status = ? WHERE id = ?', [status, tripId]);
    if (status === 'CANCELLED') {
      await connection.query(
        "UPDATE dispatch_db.driver_assignments SET status = 'CANCELLED' WHERE trip_id = ? AND status NOT IN ('COMPLETED','CANCELLED')",
        [tripId]
      );
    } else if (status === 'SCHEDULED' && rows[0].status === 'CANCELLED') {
      await connection.query(
        `UPDATE dispatch_db.driver_assignments da
         JOIN trips t ON t.id = da.trip_id AND t.driver_id = da.driver_id
         SET da.status = 'ASSIGNED'
         WHERE da.trip_id = ? AND da.status = 'CANCELLED'`,
        [tripId]
      );
    }
    await connection.commit();
    return true;
  } catch (error) {
    await connection?.rollback().catch(() => {});
    throw error;
  } finally {
    connection?.release();
  }
}

// 7. [DELETE] /api/admin/trips/:id - (Admin) Hủy chuyến xe
async function deleteTrip(req, res) {
  try {
    const tripId = parseInt(req.params.id, 10);

    // Chuyển trạng thái sang CANCELLED thay vì xóa cứng để bảo lưu lịch sử
    await setTripStatusWithAssignment(tripId, 'CANCELLED');

    return res.status(200).json({
      success: true,
      message: 'Đã hủy chuyến xe thành công!'
    });
  } catch (error) {
    console.error('Lỗi deleteTrip:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi hủy chuyến xe.'
    });
  }
}

// 8. [PATCH] /api/driver/trips/:id/status - (Tài xế/Admin) Cập nhật trạng thái chuyến xe
async function updateTripStatus(req, res) {
  try {
    const tripId = parseInt(req.params.id, 10);
    const { status } = req.body;

    const validStatuses = ['SCHEDULED', 'DEPARTED', 'COMPLETED', 'CANCELLED'];
    if (!status || !validStatuses.includes(status.toUpperCase())) {
      return res.status(400).json({
        success: false,
        message: `Trạng thái không hợp lệ! Cho phép: [${validStatuses.join(', ')}]`
      });
    }

    const [result] = await pool.query('UPDATE trips SET status = ? WHERE id = ?', [status.toUpperCase(), tripId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy chuyến xe!'
      });
    }

    return res.status(200).json({
      success: true,
      message: `Cập nhật trạng thái chuyến xe sang ${status.toUpperCase()} thành công!`
    });
  } catch (error) {
    console.error('Lỗi updateTripStatus:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi cập nhật trạng thái chuyến.'
    });
  }
}

// Admin: danh sách chuyến xe theo cấu trúc tương thích giao diện quản trị
async function adminGetTrips(req, res) {
  try {
    const [trips] = await pool.query(`
      SELECT t.id, t.route_id, t.bus_id, t.driver_id,
             CONCAT(origin.name, ' → ', destination.name) AS route,
             b.plate_number AS bus, COALESCE(u.full_name, 'Chưa phân công') AS driver,
             t.departure_time AS departure, t.arrival_time AS arrival, t.price, t.status
      FROM trips t JOIN routes r ON t.route_id = r.id
      JOIN stations origin ON r.origin_station_id = origin.id
      JOIN stations destination ON r.destination_station_id = destination.id
      JOIN buses b ON t.bus_id = b.id
      LEFT JOIN user_db.users u ON t.driver_id = u.id
      ORDER BY t.departure_time ASC, t.id DESC`);
    return res.json({ status: 'success', success: true, total: trips.length, trips });
  } catch (error) {
    console.error('adminGetTrips:', error);
    return res.status(500).json({ status: 'error', success: false, message: 'Không thể tải danh sách chuyến xe: ' + error.message });
  }
}
async function adminUpdateTripStatus(req, res) {
  try {
    const id = Number(req.params.id); const { status } = req.body;
    const allowed = ['SCHEDULED', 'DEPARTED', 'COMPLETED', 'CANCELLED'];
    if (!Number.isInteger(id) || id <= 0 || !allowed.includes(String(status).toUpperCase()))
      return res.status(400).json({ status: 'error', success: false, message: 'ID hoặc trạng thái chuyến xe không hợp lệ.' });
    const found = await setTripStatusWithAssignment(id, String(status).toUpperCase());
    if (!found) return res.status(404).json({ status: 'error', success: false, message: 'Không tìm thấy chuyến xe.' });
    return res.json({ status: 'success', success: true, message: 'Cập nhật trạng thái chuyến xe thành công.', trip: { id, status: String(status).toUpperCase() } });
  } catch (error) { return res.status(500).json({ status: 'error', success: false, message: 'Không thể cập nhật trạng thái chuyến xe.' }); }
}
const BUS_TYPES = ['SEAT', 'SLEEPER', 'LIMOUSINE'];
const ROW_POSITIONS = ['LEFT', 'CENTER', 'RIGHT'];

function normalizeBusLayout(body) {
  const floors = Array.isArray(body.layout?.floors) ? body.layout.floors : null;
  if (!floors || floors.length < 1 || floors.length > 2) {
    throw new Error('Sơ đồ xe phải có từ 1 đến 2 tầng.');
  }
  if (Number(body.floor_count) !== floors.length) {
    throw new Error('Số tầng không khớp với sơ đồ ghế.');
  }

  const normalized = floors.map((floor, floorIndex) => {
    const maxLayoutRows = body.bus_type === 'SEAT' ? 2 : 3;
    if (!Array.isArray(floor.rows) || floor.rows.length < 1 || floor.rows.length > maxLayoutRows) {
      throw new Error(body.bus_type === 'SEAT'
        ? 'Xe ghế ngồi cần cấu hình hai bên lối đi.'
        : `Tầng ${floorIndex + 1} phải có từ 1 đến 3 hàng ghế/giường.`);
    }
    const seen = new Set();
    const rows = floor.rows.map((row) => {
      const position = String(row.position || '').toUpperCase();
      const count = Number(row.count);
      const seatType = String(row.seat_type || 'STANDARD').toUpperCase();
      if (!ROW_POSITIONS.includes(position) || seen.has(position)) {
        throw new Error('Vị trí hàng ghế không hợp lệ hoặc bị trùng.');
      }
      if (!Number.isInteger(count) || count < 1 || count > 30) {
        throw new Error('Mỗi hàng phải có từ 1 đến 30 ghế/giường.');
      }
      if (!['STANDARD', 'VIP'].includes(seatType)) {
        throw new Error('Loại ghế chỉ được là STANDARD hoặc VIP.');
      }
      seen.add(position);
      return { position, count, seat_type: seatType };
    });
    if (body.bus_type === 'SEAT') {
      const positions = new Set(rows.map((row) => row.position));
      if (rows.length !== 2 || !positions.has('LEFT') || !positions.has('RIGHT') || positions.has('CENTER')) {
        throw new Error('Xe ghế ngồi cần có hai cụm ghế trái/phải và một lối đi ở giữa.');
      }
      if (rows.some((row) => row.count !== 8 && row.count !== 12)) {
        throw new Error('Mỗi bên xe ghế ngồi phải có 8 ghế (4 hàng) hoặc 12 ghế (6 hàng).');
      }
    }
    return { rows };
  });

  if (body.bus_type === 'LIMOUSINE' && normalized.length !== 1) {
    throw new Error('Xe Limousine chỉ hỗ trợ 1 tầng.');
  }
  if (body.bus_type === 'SEAT' && normalized.length !== 1) {
    throw new Error('Xe ghế ngồi hiện hỗ trợ 1 tầng.');
  }
  const total = normalized.reduce((sum, floor) =>
    sum + floor.rows.reduce((rowSum, row) => rowSum + row.count, 0), 0);
  if (total > 100) throw new Error('Một xe không được vượt quá 100 ghế/giường.');
  return { floors: normalized, total };
}

function buildSeatRows(busId, layout) {
  const result = [];
  const floorLetters = ['A', 'B'];
  const positionLetters = { LEFT: 'L', CENTER: 'C', RIGHT: 'R' };
  layout.floors.forEach((floor, floorIndex) => {
    floor.rows.forEach((row) => {
      for (let i = 1; i <= row.count; i += 1) {
        result.push([
          busId,
          `${floorLetters[floorIndex]}-${positionLetters[row.position]}${String(i).padStart(2, '0')}`,
          floorIndex + 1,
          row.seat_type,
          row.position,
          i
        ]);
      }
    });
  });
  return result;
}

async function adminGetBuses(req, res) {
  try {
    const [buses] = await pool.query(`SELECT b.id, b.plate_number, b.bus_type, b.floor_count, b.total_seats, b.status,
      (SELECT COUNT(*) FROM trips t WHERE t.bus_id=b.id) AS total_trips FROM buses b ORDER BY b.id DESC`);
    for (const bus of buses) {
      const [seats] = await pool.query(
        `SELECT seat_code, floor_number, seat_type, row_position, position_index
         FROM seats WHERE bus_id=? ORDER BY floor_number, FIELD(row_position,'LEFT','CENTER','RIGHT'), position_index`,
        [bus.id]
      );
      bus.seats = seats;
      bus.layout = {
        floors: Array.from({ length: Number(bus.floor_count) }, (_, index) => ({
          rows: ROW_POSITIONS.map((position) => {
            const rowSeats = seats.filter((seat) => Number(seat.floor_number) === index + 1 && seat.row_position === position);
            return rowSeats.length ? {
              position, count: rowSeats.length, seat_type: rowSeats[0].seat_type
            } : null;
          }).filter(Boolean)
        }))
      };
    }
    return res.json({ status: 'success', success: true, total: buses.length, buses });
  } catch (error) {
    return res.status(500).json({ status: 'error', success: false, message: 'Không thể tải danh sách xe: ' + error.message });
  }
}

async function adminUpdateBusStatus(req, res) {
  try {
    const id = Number(req.params.id);
    const { status } = req.body;
    if (!Number.isInteger(id) || id <= 0 || !['ACTIVE', 'MAINTENANCE'].includes(status)) {
      return res.status(400).json({ status: 'error', success: false, message: 'Trạng thái xe không hợp lệ.' });
    }
    const [result] = await pool.query('UPDATE buses SET status=? WHERE id=?', [status, id]);
    if (!result.affectedRows) return res.status(404).json({ status: 'error', success: false, message: 'Không tìm thấy xe.' });
    return res.json({ status: 'success', success: true, message: 'Cập nhật trạng thái xe thành công.' });
  } catch (error) {
    return res.status(500).json({ status: 'error', success: false, message: 'Không thể cập nhật trạng thái xe.' });
  }
}

async function adminCreateBus(req, res) {
  let connection;
  try {
    const { plate_number, bus_type } = req.body;
    if (!plate_number || !BUS_TYPES.includes(bus_type)) {
      return res.status(400).json({ success: false, status: 'error', message: 'Vui lòng nhập biển số và loại xe hợp lệ.' });
    }
    const layout = normalizeBusLayout(req.body);
    if (Number(req.body.total_seats) !== layout.total) {
      return res.status(400).json({ success: false, status: 'error', message: `Tổng số ghế phải bằng ${layout.total} theo sơ đồ.` });
    }
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [insert] = await connection.query(
      'INSERT INTO buses (plate_number,bus_type,floor_count,total_seats,status) VALUES (?,?,?,?,?)',
      [String(plate_number).trim().toUpperCase(), bus_type, layout.floors.length, layout.total, 'ACTIVE']
    );
    const seatRows = buildSeatRows(insert.insertId, layout);
    await connection.query(
      'INSERT INTO seats (bus_id,seat_code,floor_number,seat_type,row_position,position_index) VALUES ?',
      [seatRows]
    );
    await connection.commit();
    return res.status(201).json({ success: true, status: 'success', message: 'Thêm xe và sơ đồ ghế thành công.', bus_id: insert.insertId, total_seats: layout.total });
  } catch (error) {
    // Mất kết nối DB thì rollback cũng lỗi -> bỏ qua để vẫn trả về lỗi cho client
    await connection?.rollback().catch(() => {});
    const duplicate = error.code === 'ER_DUP_ENTRY';
    return res.status(duplicate ? 409 : 400).json({ success: false, status: 'error', message: duplicate ? 'Biển số xe đã tồn tại.' : error.message });
  } finally {
    if (connection) connection.release();
  }
}

async function adminUpdateBus(req, res) {
  let connection;
  try {
    const id = Number(req.params.id);
    const { plate_number, bus_type } = req.body;
    if (!Number.isInteger(id) || id <= 0 || !plate_number || !BUS_TYPES.includes(bus_type)) {
      return res.status(400).json({ success: false, status: 'error', message: 'Thông tin xe không hợp lệ.' });
    }
    const layout = normalizeBusLayout(req.body);
    if (Number(req.body.total_seats) !== layout.total) {
      return res.status(400).json({ success: false, status: 'error', message: `Tổng số ghế phải bằng ${layout.total} theo sơ đồ.` });
    }
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [busRows] = await connection.query('SELECT * FROM buses WHERE id=? FOR UPDATE', [id]);
    if (!busRows.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, status: 'error', message: 'Không tìm thấy xe.' });
    }
    const [tripRows] = await connection.query('SELECT COUNT(*) AS total FROM trips WHERE bus_id=?', [id]);
    const [oldSeats] = await connection.query(
      'SELECT seat_code,floor_number,seat_type,row_position,position_index FROM seats WHERE bus_id=? ORDER BY seat_code',
      [id]
    );
    const newSeatRows = buildSeatRows(id, layout).map((row) => row.slice(1));
    const oldSignature = oldSeats.map((s) => [s.seat_code, Number(s.floor_number), s.seat_type, s.row_position, Number(s.position_index)].join('|')).sort().join(';');
    const newSignature = newSeatRows.map((s) => s.join('|')).sort().join(';');
    if (Number(tripRows[0].total) > 0 && oldSignature !== newSignature) {
      await connection.rollback();
      return res.status(409).json({ success: false, status: 'error', message: 'Xe đã được sử dụng cho chuyến. Không thể thay đổi sơ đồ ghế để bảo toàn lịch sử đặt vé; chỉ có thể đổi biển số hoặc thông tin không ảnh hưởng sơ đồ.' });
    }
    await connection.query(
      'UPDATE buses SET plate_number=?,bus_type=?,floor_count=?,total_seats=? WHERE id=?',
      [String(plate_number).trim().toUpperCase(), bus_type, layout.floors.length, layout.total, id]
    );
    if (oldSignature !== newSignature) {
      await connection.query('DELETE FROM seats WHERE bus_id=?', [id]);
      const seatRows = buildSeatRows(id, layout);
      await connection.query(
        'INSERT INTO seats (bus_id,seat_code,floor_number,seat_type,row_position,position_index) VALUES ?',
        [seatRows]
      );
    }
    await connection.commit();
    return res.json({ success: true, status: 'success', message: 'Cập nhật xe thành công.' });
  } catch (error) {
    // Mất kết nối DB thì rollback cũng lỗi -> bỏ qua để vẫn trả về lỗi cho client
    await connection?.rollback().catch(() => {});
    const duplicate = error.code === 'ER_DUP_ENTRY';
    return res.status(duplicate ? 409 : 400).json({ success: false, status: 'error', message: duplicate ? 'Biển số xe đã tồn tại.' : error.message });
  } finally {
    if (connection) connection.release();
  }
}

async function adminDeleteBus(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, status: 'error', message: 'Mã xe không hợp lệ.' });
    const [result] = await pool.query("UPDATE buses SET status='MAINTENANCE' WHERE id=?", [id]);
    if (!result.affectedRows) return res.status(404).json({ success: false, status: 'error', message: 'Không tìm thấy xe.' });
    return res.json({ success: true, status: 'success', message: 'Đã chuyển xe sang trạng thái bảo trì.' });
  } catch (error) {
    return res.status(500).json({ success: false, status: 'error', message: 'Không thể ngừng hoạt động xe.' });
  }
}

module.exports = {
  searchTrips,
  getTripById,
  getTripSeats,
  getTripTracking,
  updateTripTracking,
  createTrip,
  updateTrip,
  deleteTrip,
  updateTripStatus,
  adminGetTrips, adminUpdateTripStatus, adminGetBuses, adminUpdateBusStatus, adminCreateBus, adminUpdateBus, adminDeleteBus
};
