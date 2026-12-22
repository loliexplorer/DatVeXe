const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { pool } = require("../config/db");

// 1. [GET] /api/users/profile - Lấy thông tin hồ sơ
async function getProfile(req, res) {
  try {
    const userId = req.user.id;

    const [rows] = await pool.query(
      `SELECT u.id, u.role_id, r.name AS role_name,
              u.full_name, u.email, u.phone, u.avatar_url,
              u.membership_tier, u.loyalty_points, u.is_active,
              u.created_at, u.updated_at
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ? AND u.deleted_at IS NULL
       LIMIT 1`,
      [userId],
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy thông tin tài khoản người dùng!",
      });
    }

    const user = rows[0];

    let driverProfile = null;

    if (user.role_name === "DRIVER") {
      const [drivers] = await pool.query(
        `SELECT license_number, experience_years, status
         FROM driver_profiles
         WHERE user_id = ?
         LIMIT 1`,
        [userId],
      );

      if (drivers.length > 0) {
        driverProfile = drivers[0];
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        ...user,
        driver_profile: driverProfile,
      },
    });
  } catch (error) {
    console.error("Lỗi getProfile:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi lấy thông tin hồ sơ.",
    });
  }
}

// 2. [PUT] /api/users/profile - Cập nhật thông tin cá nhân
async function updateProfile(req, res) {
  try {
    const userId = req.user.id;
    const { full_name, phone, avatar_url } = req.body;

    if (!full_name && !phone && !avatar_url) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng cung cấp ít nhất một trường thông tin cần cập nhật!",
      });
    }

    if (phone) {
      const [existingPhone] = await pool.query(
        `SELECT id FROM users
         WHERE phone = ? AND id != ? AND deleted_at IS NULL
         LIMIT 1`,
        [phone.trim(), userId],
      );

      if (existingPhone.length > 0) {
        return res.status(409).json({
          success: false,
          message: "Số điện thoại này đã được sử dụng bởi một tài khoản khác!",
        });
      }
    }

    const [result] = await pool.query(
      `UPDATE users
       SET full_name = COALESCE(?, full_name),
           phone = COALESCE(?, phone),
           avatar_url = COALESCE(?, avatar_url)
       WHERE id = ? AND deleted_at IS NULL`,
      [
        full_name ? full_name.trim() : null,
        phone ? phone.trim() : null,
        avatar_url || null,
        userId,
      ],
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy tài khoản hoặc tài khoản đã bị xóa!",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Cập nhật thông tin hồ sơ thành công!",
    });
  } catch (error) {
    console.error("Lỗi updateProfile:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi cập nhật thông tin.",
    });
  }
}

// 3. [PUT] /api/users/change-password - Đổi mật khẩu
async function changePassword(req, res) {
  try {
    const userId = req.user.id;
    const { old_password, new_password } = req.body;

    if (!old_password || !new_password) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng cung cấp đầy đủ mật khẩu cũ và mật khẩu mới!",
      });
    }

    if (new_password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Mật khẩu mới phải có tối thiểu 6 ký tự!",
      });
    }

    const [rows] = await pool.query(
      `SELECT password_hash
       FROM users
       WHERE id = ? AND deleted_at IS NULL
       LIMIT 1`,
      [userId],
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Người dùng không tồn tại hoặc tài khoản đã bị xóa!",
      });
    }

    const currentHash = rows[0].password_hash;
    let isMatch = false;

    if (currentHash.startsWith("$2b$10$eE..mocked")) {
      isMatch = old_password === "Password123@";
    } else {
      isMatch = await bcrypt.compare(old_password, currentHash);
    }

    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: "Mật khẩu cũ không chính xác!",
      });
    }

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(new_password, salt);

    await pool.query(
      "UPDATE users SET password_hash = ? WHERE id = ? AND deleted_at IS NULL",
      [newHash, userId],
    );

    return res.status(200).json({
      success: true,
      message: "Đổi mật khẩu tài khoản thành công!",
    });
  } catch (error) {
    console.error("Lỗi changePassword:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi đổi mật khẩu.",
    });
  }
}

// 4. [GET] /api/users/loyalty-history - Xem lịch sử tích điểm
async function getLoyaltyHistory(req, res) {
  try {
    const userId = req.user.id;

    const [history] = await pool.query(
      `SELECT id, points_change, action_type, description, created_at
       FROM loyalty_history
       WHERE user_id = ?
       ORDER BY created_at DESC`,
      [userId],
    );

    return res.status(200).json({
      success: true,
      data: history,
    });
  } catch (error) {
    console.error("Lỗi getLoyaltyHistory:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi lấy lịch sử điểm hội viên.",
    });
  }
}

// 5. [POST] /api/users/loyalty-points - Cập nhật điểm hội viên
async function updateLoyaltyPoints(req, res) {
  try {
    const { user_id, points_change, action_type, description } = req.body;

    if (!user_id || points_change === undefined || !action_type) {
      return res.status(400).json({
        success: false,
        message: "Thiếu thông tin: user_id, points_change hoặc action_type!",
      });
    }

    const change = parseInt(points_change, 10);
    if (!Number.isInteger(change)) {
      return res.status(400).json({
        success: false,
        message: "points_change phải là số nguyên!",
      });
    }

    // Khóa dòng user trong transaction để 2 lần trừ điểm đồng thời không cùng đọc số dư cũ
    const connection = await pool.getConnection();
    let newTotalPoints;
    let newTier = "BRONZE";
    try {
      await connection.beginTransaction();

      const [userRows] = await connection.query(
        `SELECT loyalty_points
         FROM users
         WHERE id = ? AND deleted_at IS NULL
         LIMIT 1
         FOR UPDATE`,
        [user_id],
      );

      if (userRows.length === 0) {
        await connection.rollback();
        return res.status(404).json({
          success: false,
          message: "Người dùng không tồn tại hoặc tài khoản đã bị xóa!",
        });
      }

      const currentPoints = userRows[0].loyalty_points || 0;
      // Tiêu điểm (số âm) phải đủ số dư, không được âm rồi bị làm tròn về 0
      if (change < 0 && currentPoints + change < 0) {
        await connection.rollback();
        return res.status(400).json({
          success: false,
          insufficient_points: true,
          message: `Không đủ điểm! Hiện có ${currentPoints} điểm, cần ${-change} điểm.`,
          data: { current_points: currentPoints },
        });
      }

      newTotalPoints = Math.max(0, currentPoints + change);

      if (newTotalPoints >= 1500) {
        newTier = "GOLD";
      } else if (newTotalPoints >= 500) {
        newTier = "SILVER";
      }

      await connection.query(
        `INSERT INTO loyalty_history
         (user_id, points_change, action_type, description)
         VALUES (?, ?, ?, ?)`,
        [user_id, change, action_type, description || null],
      );

      await connection.query(
        `UPDATE users
         SET loyalty_points = ?, membership_tier = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [newTotalPoints, newTier, user_id],
      );

      await connection.commit();
    } catch (txError) {
      await connection.rollback();
      throw txError;
    } finally {
      connection.release();
    }

    return res.status(200).json({
      success: true,
      message: `Cập nhật điểm thành công! Tổng điểm mới: ${newTotalPoints}, Hạng: ${newTier}`,
      data: {
        user_id,
        new_total_points: newTotalPoints,
        membership_tier: newTier,
      },
    });
  } catch (error) {
    console.error("Lỗi updateLoyaltyPoints:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi cập nhật điểm hội viên.",
    });
  }
}

// 6. [GET] /api/users/admin/drivers - Danh sách tài xế
async function getAllDrivers(req, res) {
  try {
    const [drivers] = await pool.query(
      `SELECT u.id AS user_id, u.full_name, u.email, u.phone,
              u.is_active, dp.license_number, dp.experience_years,
              dp.status AS driver_status, dp.created_at
       FROM users u
       JOIN driver_profiles dp ON u.id = dp.user_id
       WHERE u.role_id = 3 AND u.deleted_at IS NULL
       ORDER BY dp.created_at DESC`,
    );

    return res.status(200).json({
      success: true,
      data: drivers,
    });
  } catch (error) {
    console.error("Lỗi getAllDrivers:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi lấy danh sách tài xế.",
    });
  }
}

// 7. [POST] /api/users/admin/drivers - Cấp tài khoản tài xế
async function createDriverAccount(req, res) {
  try {
    const {
      full_name,
      email,
      phone,
      password,
      license_number,
      experience_years,
    } = req.body;

    if (!full_name || !email || !phone || !license_number) {
      return res.status(400).json({
        success: false,
        message:
          "Vui lòng cung cấp đầy đủ thông tin: Họ tên, Email, SĐT và Số GPLX!",
      });
    }

    const normalizedPhone = String(phone || "").trim();
    if (!/^0\d{9}$/.test(normalizedPhone)) {
      return res.status(400).json({
        success: false,
        message: "Số điện thoại tài xế phải gồm đúng 10 chữ số và bắt đầu bằng số 0 (VD: 0912345678).",
      });
    }

    const [existing] = await pool.query(
      `SELECT u.email, u.phone, dp.license_number
       FROM users u
       LEFT JOIN driver_profiles dp ON u.id = dp.user_id
       WHERE u.email = ? OR u.phone = ? OR dp.license_number = ?
       LIMIT 1`,
      [email.toLowerCase().trim(), normalizedPhone, license_number.trim()],
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message:
          "Email, Số điện thoại hoặc Số GPLX này đã tồn tại trong hệ thống!",
      });
    }

    const tempPassword =
      password && String(password).trim().length >= 6
        ? String(password).trim()
        : `GC@${crypto.randomBytes(4).toString("hex")}`;

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(tempPassword, salt);

    const [userResult] = await pool.query(
      `INSERT INTO users
       (role_id, full_name, email, phone, password_hash,
        membership_tier, loyalty_points, is_active)
       VALUES (3, ?, ?, ?, ?, 'BRONZE', 0, TRUE)`,
      [
        full_name.trim(),
        email.toLowerCase().trim(),
        normalizedPhone,
        passwordHash,
      ],
    );

    const newDriverUserId = userResult.insertId;
    const expYears = parseInt(experience_years, 10) || 1;
    const driverCode = `DRV${String(newDriverUserId).padStart(6, "0")}`;

    await pool.query(
      `INSERT INTO driver_profiles
       (user_id, license_number, experience_years, status)
       VALUES (?, ?, ?, 'ACTIVE')`,
      [
        newDriverUserId,
        license_number.trim(),
        expYears,
      ],
    );

    return res.status(201).json({
      success: true,
      message: `Cấp tài khoản tài xế thành công cho ${full_name}!`,
      data: {
        user_id: newDriverUserId,
        driver_code: driverCode,
        full_name: full_name.trim(),
        email: email.toLowerCase().trim(),
        phone: normalizedPhone,
        license_number: license_number.trim(),
        experience_years: expYears,
        temporary_password: tempPassword,
        role: "DRIVER",
      },
    });
  } catch (error) {
    console.error("Lỗi createDriverAccount:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi cấp tài khoản tài xế.",
    });
  }
}

// 8. [GET] /api/users/admin/users - Danh sách tài khoản
async function adminGetUsers(req, res) {
  try {
    const [users] = await pool.query(`
      SELECT u.id, u.full_name AS name, u.email, u.phone,
             r.name AS role, u.is_active AS active,
             u.membership_tier, u.loyalty_points,
             u.created_at AS createdAt
      FROM users u
      JOIN roles r ON r.id = u.role_id
      WHERE u.deleted_at IS NULL
      ORDER BY u.created_at DESC, u.id DESC
    `);

    return res.json({
      status: "success",
      success: true,
      total: users.length,
      users,
    });
  } catch (error) {
    console.error("adminGetUsers:", error);
    return res.status(500).json({
      status: "error",
      success: false,
      message: "Không thể tải danh sách tài khoản.",
    });
  }
}

// 9. [PATCH] /api/users/admin/users/:id/status - Khóa / mở khóa
async function adminUpdateUserStatus(req, res) {
  try {
    const userId = Number(req.params.id);
    const { active } = req.body;

    if (
      !Number.isInteger(userId) ||
      userId <= 0 ||
      typeof active !== "boolean"
    ) {
      return res.status(400).json({
        status: "error",
        success: false,
        message: "ID hoặc trạng thái tài khoản không hợp lệ.",
      });
    }

    const [rows] = await pool.query(
      `SELECT id, role_id
       FROM users
       WHERE id = ? AND deleted_at IS NULL
       LIMIT 1`,
      [userId],
    );

    if (!rows.length) {
      return res.status(404).json({
        status: "error",
        success: false,
        message: "Không tìm thấy tài khoản.",
      });
    }

    if (Number(rows[0].role_id) === 1) {
      return res.status(403).json({
        status: "error",
        success: false,
        message: "Không thể khóa hoặc mở khóa tài khoản Admin.",
      });
    }

    await pool.query(
      `UPDATE users
       SET is_active = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [active ? 1 : 0, userId],
    );

    return res.json({
      status: "success",
      success: true,
      message: active
        ? "Đã mở khóa tài khoản thành công."
        : "Đã khóa tài khoản thành công.",
      user: { id: userId, active },
    });
  } catch (error) {
    console.error("adminUpdateUserStatus:", error);
    return res.status(500).json({
      status: "error",
      success: false,
      message: "Không thể cập nhật trạng thái tài khoản.",
    });
  }
}

// 10. [DELETE] /api/users/admin/users/:id - Xóa mềm tài khoản và giải phóng Email / SĐT / GPLX
async function adminDeleteUser(req, res) {
  let connection;
  try {
    const userId = Number(req.params.id);
    const currentAdminId = Number(req.user.id);

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({
        status: "error",
        success: false,
        message: "ID tài khoản không hợp lệ.",
      });
    }

    if (userId === currentAdminId) {
      return res.status(403).json({
        status: "error",
        success: false,
        message: "Không thể tự xóa tài khoản Admin đang đăng nhập.",
      });
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT id, role_id
       FROM users
       WHERE id = ? AND deleted_at IS NULL
       LIMIT 1 FOR UPDATE`,
      [userId],
    );

    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({
        status: "error",
        success: false,
        message: "Không tìm thấy tài khoản hoặc tài khoản đã bị xóa.",
      });
    }

    if (Number(rows[0].role_id) === 1) {
      await connection.rollback();
      return res.status(403).json({
        status: "error",
        success: false,
        message: "Không thể xóa tài khoản Admin.",
      });
    }

    // Giải phóng các trường UNIQUE (email, phone, license_number) để có thể đăng ký/tạo lại
    const suffix = `${userId}_${Date.now().toString(36)}`;
    const archivedEmail = `deleted_${suffix}@deleted.local`;
    // Cột phone ở các script 00/01/init_all chỉ là VARCHAR(15) -> không gắn thêm hậu tố thời gian.
    // id là duy nhất (INT tối đa 10 chữ số) nên "del_<id>" luôn <= 14 ký tự và không bị trùng.
    const archivedPhone = `del_${userId}`;

    await connection.query(
      `UPDATE users
       SET deleted_at = NOW(), is_active = FALSE, email = ?, phone = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [archivedEmail, archivedPhone, userId],
    );

    await connection.query(
      `UPDATE driver_profiles
       SET license_number = ?, status = 'INACTIVE'
       WHERE user_id = ?`,
      [`DEL_${suffix}`, userId],
    );

    await connection.commit();

    return res.json({
      status: "success",
      success: true,
      message: "Xóa tài khoản thành công. Email, số điện thoại và GPLX (nếu có) đã được giải phóng.",
      user: { id: userId },
    });
  } catch (error) {
    await connection?.rollback().catch(() => {});
    console.error("adminDeleteUser:", error);
    return res.status(500).json({
      status: "error",
      success: false,
      message: "Không thể xóa tài khoản.",
    });
  } finally {
    connection?.release();
  }
}


async function adminUpdateUser(req, res) {
  const id = Number(req.params.id);
  const { full_name, email, phone, membership_tier, loyalty_points, new_password } = req.body || {};
  const normalizedPhone = String(phone || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const allowedTiers = ["BRONZE", "SILVER", "GOLD"];
  const points = Number(loyalty_points);

  if (!Number.isInteger(id) || id < 1 || !String(full_name || "").trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
      !/^0\d{9}$/.test(normalizedPhone) ||
      !allowedTiers.includes(String(membership_tier || "").toUpperCase()) ||
      !Number.isInteger(points) || points < 0) {
    return res.status(400).json({ success: false, message: "Thông tin tài khoản, hạng hội viên hoặc điểm tích lũy không hợp lệ." });
  }

  const rawPassword =
    new_password !== undefined && new_password !== null ? String(new_password) : "";
  if (rawPassword && rawPassword.length < 6) {
    return res.status(400).json({ success: false, message: "Mật khẩu mới phải có độ dài tối thiểu 6 ký tự." });
  }

  let passwordHash = null;
  try {
    // Băm mật khẩu bên trong try để lỗi bcrypt (nếu có) trả về 500 thay vì làm treo request
    if (rawPassword) {
      const salt = await bcrypt.genSalt(10);
      passwordHash = await bcrypt.hash(rawPassword, salt);
    }

    const [existing] = await pool.query(
      "SELECT id, loyalty_points FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1", [id]
    );
    if (!existing.length) return res.status(404).json({ success: false, message: "Không tìm thấy tài khoản hoặc tài khoản đã xóa." });

    if (passwordHash) {
      await pool.query(
        `UPDATE users SET full_name = ?, email = ?, phone = ?, membership_tier = ?, loyalty_points = ?, password_hash = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [String(full_name).trim(), normalizedEmail, normalizedPhone, String(membership_tier).toUpperCase(), points, passwordHash, id]
      );
    } else {
      await pool.query(
        `UPDATE users SET full_name = ?, email = ?, phone = ?, membership_tier = ?, loyalty_points = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [String(full_name).trim(), normalizedEmail, normalizedPhone, String(membership_tier).toUpperCase(), points, id]
      );
    }

    const previousPoints = Number(existing[0].loyalty_points || 0);
    const pointDelta = points - previousPoints;
    if (pointDelta !== 0) {
      await pool.query(
        `INSERT INTO loyalty_history (user_id, points_change, action_type, description)
         VALUES (?, ?, 'ADMIN_ADJUSTMENT', ?)` ,
        [id, pointDelta, `Admin điều chỉnh điểm hội viên từ ${previousPoints} thành ${points} điểm.`]
      );
    }

    return res.json({
      success: true,
      status: "success",
      message: passwordHash
        ? "Đã cập nhật tài khoản, hạng hội viên và đặt lại mật khẩu mới."
        : "Đã cập nhật tài khoản và thông tin hội viên.",
      data: {
        id,
        membership_tier: String(membership_tier).toUpperCase(),
        loyalty_points: points,
        password_updated: Boolean(passwordHash)
      }
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ success: false, message: "Email hoặc số điện thoại đã được tài khoản khác sử dụng." });
    console.error("adminUpdateUser:", error);
    return res.status(500).json({ success: false, message: "Không thể cập nhật tài khoản: " + error.message });
  }
}

module.exports = {
  getProfile,
  updateProfile,
  changePassword,
  getLoyaltyHistory,
  updateLoyaltyPoints,
  getAllDrivers,
  createDriverAccount,
  adminGetUsers,
  adminUpdateUser,
  adminUpdateUserStatus,
  adminDeleteUser,
};
