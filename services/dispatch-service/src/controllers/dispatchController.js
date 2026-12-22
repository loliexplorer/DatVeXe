const pool = require("../config/db");

// Phát hiện trùng tài xế/xe theo toàn bộ khoảng chuyến và thời gian nghỉ 90 phút.
// Dùng thời gian thực từ trip_db khi có; giữ fallback ngày/giờ của bản ghi điều phối cũ.
async function findDispatchConflict({
  excludeId = 0,
  tripId,
  driverId,
  busPlate,
  shiftDate,
  departureTime,
}) {
  const [rows] = await pool.execute(
    `
    SELECT da.id, da.driver_name, da.bus_plate, da.shift_date, da.departure_time
    FROM driver_assignments da
    LEFT JOIN trip_db.trips existing_trip ON existing_trip.id = da.trip_id
    LEFT JOIN trip_db.trips candidate_trip ON candidate_trip.id = ?
    WHERE da.id <> ? AND da.status NOT IN ('CANCELLED','COMPLETED')
      AND (da.driver_id = ? OR da.bus_plate = ?)
      AND (
        (candidate_trip.id IS NOT NULL AND existing_trip.id IS NOT NULL
          AND existing_trip.departure_time < DATE_ADD(candidate_trip.arrival_time, INTERVAL 90 MINUTE)
          AND existing_trip.arrival_time > DATE_SUB(candidate_trip.departure_time, INTERVAL 90 MINUTE))
        OR (da.shift_date = ? AND da.departure_time = ?)
      )
    LIMIT 1
  `,
    [tripId, excludeId, driverId, busPlate, shiftDate, departureTime],
  );
  return rows[0] || null;
}

// Helper gửi thông báo In-App sang notification-service (không làm gián đoạn luồng điều phối nếu lỗi)
async function notifyDriverInApp({
  userId,
  subject,
  content,
  type = "DISPATCH_ALERT",
}) {
  if (!userId || !subject || !content) return;
  const notificationServiceUrl =
    process.env.NOTIFICATION_SERVICE_URL || "http://localhost:5005";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const resp = await fetch(
      `${notificationServiceUrl}/api/notifications/in-app`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-key":
            process.env.INTERNAL_SERVICE_KEY ||
            "EcoBusInternalServiceSecret2026!@",
        },
        body: JSON.stringify({
          user_id: Number(userId),
          type,
          subject,
          content,
        }),
        signal: controller.signal,
      },
    );
    if (!resp.ok) {
      console.warn(
        `⚠️ [dispatch-service] In-App notification HTTP ${resp.status} for driver #${userId}`,
      );
    }
  } catch (err) {
    console.warn(
      `⚠️ [dispatch-service] Could not notify driver #${userId}:`,
      err.message,
    );
  } finally {
    clearTimeout(timeout);
  }
}

// Helper đồng bộ trạng thái ca chạy sang trip-service để đóng mở bán vé theo trạng thái thực tế
async function syncTripStatus(tripId, assignmentStatus) {
  const statusMap = {
    ASSIGNED: "SCHEDULED",
    IN_PROGRESS: "DEPARTED",
    DELAYED: "DEPARTED",
    COMPLETED: "COMPLETED",
    CANCELLED: "CANCELLED",
  };
  const mappedStatus = statusMap[String(assignmentStatus || "").toUpperCase()];
  if (!tripId || !mappedStatus) return;

  const tripServiceUrl = process.env.TRIP_SERVICE_URL || 'http://localhost:5002';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const resp = await fetch(`${tripServiceUrl}/api/driver/trips/${tripId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-key': process.env.INTERNAL_SERVICE_KEY || 'EcoBusInternalServiceSecret2026!@'
      },
      body: JSON.stringify({ status: mappedStatus }),
      signal: controller.signal
    });
    if (!resp.ok) {
      console.warn(`⚠️ [dispatch-service] Sync trip #${tripId} -> ${mappedStatus} returned HTTP ${resp.status}`);
    }
  } catch (err) {
    console.warn(`⚠️ [dispatch-service] Could not sync trip #${tripId} -> ${mappedStatus}:`, err.message);
  } finally {
    clearTimeout(timeout);
  }
}

// 1. Tài xế xem lịch phân công ca chạy của mình
const getMySchedule = async (req, res) => {
  const driverId = req.user.id;
  const { status } = req.query;

  try {
    let query = "SELECT * FROM driver_assignments WHERE driver_id = ?";
    const params = [driverId];

    if (status) {
      query += " AND status = ?";
      params.push(String(status).toUpperCase());
    }

    query += " ORDER BY shift_date ASC, departure_time ASC";
    const [rows] = await pool.query(query, params);

    return res.status(200).json({
      success: true,
      total: rows.length,
      data: rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy lịch phân công tài xế: " + error.message,
    });
  }
};

// 2. Admin xem toàn bộ bảng điều phối
const getAllAssignments = async (req, res) => {
  const { status, driver_id } = req.query;

  try {
    const conditions = [];
    const params = [];

    if (status) {
      conditions.push("status = ?");
      params.push(String(status).toUpperCase());
    }
    if (driver_id) {
      conditions.push("driver_id = ?");
      params.push(Number(driver_id));
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const [rows] = await pool.query(
      `SELECT da.*,
        (SELECT jl.event_type FROM journey_logs jl WHERE jl.assignment_id = da.id ORDER BY jl.logged_at DESC, jl.id DESC LIMIT 1) AS latest_log_type,
        (SELECT jl.checkpoint_name FROM journey_logs jl WHERE jl.assignment_id = da.id ORDER BY jl.logged_at DESC, jl.id DESC LIMIT 1) AS latest_log_checkpoint,
        (SELECT jl.description FROM journey_logs jl WHERE jl.assignment_id = da.id ORDER BY jl.logged_at DESC, jl.id DESC LIMIT 1) AS latest_log_description,
        (SELECT jl.logged_at FROM journey_logs jl WHERE jl.assignment_id = da.id ORDER BY jl.logged_at DESC, jl.id DESC LIMIT 1) AS latest_log_at,
        (SELECT COUNT(*) FROM journey_logs jl WHERE jl.assignment_id = da.id) AS logs_count
       FROM driver_assignments da ${whereClause.replace(/\bstatus\b/g, "da.status").replace(/\bdriver_id\b/g, "da.driver_id")}
       ORDER BY da.shift_date DESC, da.id DESC`,
      params,
    );

    return res.status(200).json({
      success: true,
      total: rows.length,
      data: rows,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy danh sách điều phối: " + error.message,
    });
  }
};

// 3. Admin phân công tài xế và xe cho chuyến đi
const createAssignment = async (req, res) => {
  const {
    trip_id,
    driver_id,
    driver_name,
    bus_plate,
    route_name,
    shift_date,
    departure_time,
    notes = "",
  } = req.body;

  if (
    !trip_id ||
    !driver_id ||
    !driver_name ||
    !bus_plate ||
    !route_name ||
    !shift_date ||
    !departure_time
  ) {
    return res.status(400).json({
      success: false,
      message:
        "Vui lòng cung cấp đủ trip_id, driver_id, driver_name, bus_plate, route_name, shift_date, departure_time!",
    });
  }

  try {
    const [sameTrip] = await pool.execute(
      "SELECT id FROM driver_assignments WHERE trip_id = ? LIMIT 1",
      [trip_id],
    );
    if (sameTrip.length) {
      return res
        .status(409)
        .json({
          success: false,
          message:
            "Chuyến này đã có phân công. Hãy dùng chức năng Sửa để đổi tài xế hoặc xe.",
        });
    }
    const conflict = await findDispatchConflict({
      tripId: trip_id,
      driverId: driver_id,
      busPlate: bus_plate,
      shiftDate: shift_date,
      departureTime: departure_time,
    });
    if (conflict) {
      return res.status(409).json({
        success: false,
        message: `Trùng lịch điều phối: tài xế hoặc xe đã có chuyến gần thời gian này (${conflict.departure_time} ngày ${conflict.shift_date}); cần nghỉ tối thiểu 90 phút.`,
        data: conflict,
      });
    }
    const [result] = await pool.execute(
      `INSERT INTO driver_assignments
       (trip_id, driver_id, driver_name, bus_plate, route_name, shift_date, departure_time, status, notes, assigned_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ASSIGNED', ?, ?)`,
      [
        trip_id,
        driver_id,
        driver_name,
        bus_plate,
        route_name,
        shift_date,
        departure_time,
        notes,
        req.user.id,
      ],
    );

    await pool.execute(
      `UPDATE trip_db.trips t
       JOIN trip_db.buses b ON b.plate_number = ?
       SET t.driver_id = ?, t.bus_id = b.id
       WHERE t.id = ?`,
      [bus_plate, driver_id, trip_id],
    );
    const [created] = await pool.execute(
      "SELECT * FROM driver_assignments WHERE id = ?",
      [result.insertId],
    );

    await notifyDriverInApp({
      userId: driver_id,
      subject: `Phân công ca mới: ${route_name}`,
      content: `Xe ${bus_plate} • Ngày ${shift_date} lúc ${departure_time}${notes ? ` • Ghi chú: ${notes}` : ""}`,
    });

    return res.status(201).json({
      success: true,
      message: `Đã phân công tài xế ${driver_name} (${bus_plate}) thành công!`,
      data: created[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi tạo phân công ca chạy: " + error.message,
    });
  }
};

// 4. Cập nhật trạng thái ca chạy (Tài xế hoặc Admin)
const updateAssignmentStatus = async (req, res) => {
  const { id } = req.params;
  const { status, notes } = req.body;

  const validStatuses = [
    "ASSIGNED",
    "IN_PROGRESS",
    "COMPLETED",
    "DELAYED",
    "CANCELLED",
  ];
  const normalizedStatus = String(status || "").toUpperCase();
  if (!validStatuses.includes(normalizedStatus)) {
    return res.status(400).json({
      success: false,
      message: `Trạng thái không hợp lệ. Phải thuộc: [${validStatuses.join(", ")}]`,
    });
  }

  try {
    const [existing] = await pool.execute(
      "SELECT * FROM driver_assignments WHERE id = ?",
      [id],
    );
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy ca chạy cần cập nhật!",
      });
    }

    const assignment = existing[0];
    if (
      req.user.role.toUpperCase() === "DRIVER" &&
      assignment.driver_id !== req.user.id
    ) {
      return res.status(403).json({
        success: false,
        message: "Bạn không thể cập nhật trạng thái ca chạy của tài xế khác!",
      });
    }

    // Tài xế không được chạy ca của chuyến đã bị hủy (Admin vẫn có thể khôi phục từ bảng điều phối)
    if (req.user.role.toUpperCase() !== "ADMIN" && normalizedStatus !== "CANCELLED") {
      const [tripRows] = await pool.execute(
        "SELECT status FROM trip_db.trips WHERE id = ?",
        [assignment.trip_id],
      );
      if (String(tripRows[0]?.status || "").toUpperCase() === "CANCELLED") {
        return res.status(409).json({
          success: false,
          message: "Chuyến này đã bị hủy, không thể cập nhật ca chạy. Vui lòng liên hệ điều phối!",
        });
      }
    }

    await pool.execute(
      "UPDATE driver_assignments SET status = ?, notes = COALESCE(?, notes) WHERE id = ?",
      [normalizedStatus, notes !== undefined ? notes : null, id],
    );

    await syncTripStatus(assignment.trip_id, normalizedStatus);

    const [updated] = await pool.execute(
      "SELECT * FROM driver_assignments WHERE id = ?",
      [id],
    );

    const caCode = `CA-${String(id).padStart(4, "0")}`;
    await notifyDriverInApp({
      userId: assignment.driver_id,
      subject: `Cập nhật ca ${caCode}: ${normalizedStatus}`,
      content: `Tuyến ${assignment.route_name} (${assignment.bus_plate}) chuyển trạng thái sang ${normalizedStatus}${notes ? ` • Ghi chú: ${notes}` : ""}.`,
    });

    return res.status(200).json({
      success: true,
      message: `Đã cập nhật trạng thái ca chạy #${id} sang ${normalizedStatus}!`,
      data: updated[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi cập nhật trạng thái ca chạy: " + error.message,
    });
  }
};

// 5. Tài xế ghi nhật ký trạm dừng / báo cáo sự cố dọc đường
const addJourneyLog = async (req, res) => {
  const { id } = req.params;
  const {
    checkpoint_name,
    event_type,
    description = "",
    latitude = null,
    longitude = null,
  } = req.body;

  const validEvents = ["DEPARTED", "REST_STOP", "INCIDENT", "ARRIVED"];
  const normalizedEvent = String(event_type || "").toUpperCase();

  if (!checkpoint_name || !validEvents.includes(normalizedEvent)) {
    return res.status(400).json({
      success: false,
      message: `Vui lòng cung cấp checkpoint_name và event_type thuộc [${validEvents.join(", ")}]!`,
    });
  }

  try {
    const [existing] = await pool.execute(
      "SELECT * FROM driver_assignments WHERE id = ?",
      [id],
    );
    if (existing.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy ca chạy tương ứng!",
      });
    }

    if (
      req.user.role.toUpperCase() === "DRIVER" &&
      existing[0].driver_id !== req.user.id
    ) {
      return res.status(403).json({
        success: false,
        message: "Bạn không thể ghi nhật ký cho ca chạy của tài xế khác!",
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO journey_logs (assignment_id, checkpoint_name, event_type, description, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, checkpoint_name, normalizedEvent, description, latitude, longitude],
    );

    // Nếu báo cáo sự cố, tự động gắn ghi chú hoặc đánh dấu DELAYED nếu cần
    if (normalizedEvent === "INCIDENT") {
      await pool.execute(
        'UPDATE driver_assignments SET status = "DELAYED", notes = ? WHERE id = ?',
        [`[Sự cố] ${checkpoint_name}: ${description}`, id],
      );
      await notifyDriverInApp({
        userId: existing[0].driver_id,
        subject: `Cảnh báo sự cố: ${checkpoint_name}`,
        content:
          description ||
          `Ca CA-${String(id).padStart(4, "0")} (${existing[0].route_name}) đã chuyển sang trạng thái DELAYED.`,
      });
    }

    const [logRow] = await pool.execute(
      "SELECT * FROM journey_logs WHERE id = ?",
      [result.insertId],
    );
    return res.status(201).json({
      success: true,
      message:
        normalizedEvent === "INCIDENT"
          ? "Đã ghi nhận báo cáo sự cố dọc đường và cập nhật cảnh báo DELAYED!"
          : "Đã ghi nhận nhật ký hành trình thành công!",
      data: logRow[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi ghi nhật ký hành trình: " + error.message,
    });
  }
};

// 6. Xem nhật ký hành trình & sự cố theo tripId (Public cho hành khách / Admin theo dõi)
const getTripJourneyLogs = async (req, res) => {
  const { tripId } = req.params;

  try {
    const [assignments] = await pool.execute(
      "SELECT * FROM driver_assignments WHERE trip_id = ? ORDER BY id DESC LIMIT 1",
      [tripId],
    );

    if (assignments.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Chưa có thông tin điều phối cho chuyến xe này!",
      });
    }

    const assignment = assignments[0];
    const [logs] = await pool.execute(
      "SELECT * FROM journey_logs WHERE assignment_id = ? ORDER BY logged_at ASC",
      [assignment.id],
    );

    return res.status(200).json({
      success: true,
      data: {
        assignment,
        logs,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy nhật ký hành trình: " + error.message,
    });
  }
};

const updateAssignment = async (req, res) => {
  const id = Number(req.params.id);
  const {
    trip_id,
    driver_id,
    driver_name,
    bus_plate,
    route_name,
    shift_date,
    departure_time,
    notes,
  } = req.body || {};
  if (!Number.isInteger(id) || id < 1)
    return res
      .status(400)
      .json({ success: false, message: "ID phân công không hợp lệ." });
  try {
    const [existing] = await pool.execute(
      "SELECT * FROM driver_assignments WHERE id=?",
      [id],
    );
    if (!existing.length)
      return res
        .status(404)
        .json({ success: false, message: "Không tìm thấy phân công." });
    const old = existing[0];
    const next = {
      trip_id: trip_id ?? old.trip_id,
      driver_id: driver_id ?? old.driver_id,
      driver_name: driver_name ?? old.driver_name,
      bus_plate: bus_plate ?? old.bus_plate,
      route_name: route_name ?? old.route_name,
      shift_date: shift_date ?? old.shift_date,
      departure_time: departure_time ?? old.departure_time,
      notes: notes ?? old.notes,
    };
    const conflict = await findDispatchConflict({
      excludeId: id,
      tripId: next.trip_id,
      driverId: next.driver_id,
      busPlate: next.bus_plate,
      shiftDate: next.shift_date,
      departureTime: next.departure_time,
    });
    if (conflict)
      return res.status(409).json({
        success: false,
        message:
          "Tài xế hoặc xe đã có chuyến khác trong khoảng thời gian này; cần nghỉ tối thiểu 90 phút.",
      });
    await pool.execute(
      `UPDATE driver_assignments SET trip_id=?,driver_id=?,driver_name=?,bus_plate=?,route_name=?,shift_date=?,departure_time=?,notes=?,updated_at=NOW() WHERE id=?`,
      [
        next.trip_id,
        next.driver_id,
        next.driver_name,
        next.bus_plate,
        next.route_name,
        next.shift_date,
        next.departure_time,
        next.notes,
        id,
      ],
    );
    // Đồng bộ phân công về trip_db để lịch chạy và màn hình chuyến dùng cùng một tài xế/xe.
    await pool.execute(
      `UPDATE trip_db.trips t
       JOIN trip_db.buses b ON b.plate_number = ?
       SET t.driver_id = ?, t.bus_id = b.id
       WHERE t.id = ?`,
      [next.bus_plate, next.driver_id, next.trip_id],
    );
    const [updated] = await pool.execute(
      "SELECT * FROM driver_assignments WHERE id=?",
      [id],
    );
    return res.json({
      success: true,
      message: "Đã cập nhật phân công.",
      data: updated[0],
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Không thể cập nhật phân công: " + error.message,
    });
  }
};
const cancelAssignment = async (req, res) => {
  const id = Number(req.params.id);
  try {
    const [existing] = await pool.execute(
      "SELECT trip_id FROM driver_assignments WHERE id = ?",
      [id],
    );
    const [result] = await pool.execute(
      "UPDATE driver_assignments SET status='CANCELLED', updated_at=NOW() WHERE id=? AND status NOT IN ('COMPLETED','CANCELLED')",
      [id],
    );
    if (!result.affectedRows)
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy phân công hoặc phân công đã kết thúc.",
      });
    if (existing.length) {
      await pool.execute(
        "UPDATE trip_db.trips SET driver_id = NULL WHERE id = ? AND status = 'SCHEDULED'",
        [existing[0].trip_id],
      );
    }
    return res.json({
      success: true,
      message:
        "Đã hủy phân công; chuyến vẫn được giữ và cần phân công tài xế khác nếu chưa hủy chuyến.",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Không thể hủy phân công: " + error.message,
    });
  }
};

module.exports = {
  getMySchedule,
  getAllAssignments,
  createAssignment,
  updateAssignment,
  cancelAssignment,
  updateAssignmentStatus,
  addJourneyLog,
  getTripJourneyLogs,
};
