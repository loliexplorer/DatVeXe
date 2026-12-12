const pool = require('../config/db');

/**
 * Helper kiểm tra điều kiện áp dụng mã & tính số tiền giảm
 */
function evaluateVoucher(voucher, orderAmount, routeName = '') {
  const now = new Date();
  const amount = Number(orderAmount);

  if (!voucher.is_active) {
    return { valid: false, status: 400, message: 'Mã giảm giá này đã tạm ngưng hoạt động!' };
  }
  if (now < new Date(voucher.start_date)) {
    return { valid: false, status: 400, message: 'Mã giảm giá chưa đến thời gian áp dụng!' };
  }
  if (now > new Date(voucher.end_date)) {
    return { valid: false, status: 400, message: 'Mã giảm giá đã hết hạn sử dụng!' };
  }
  if (voucher.used_count >= voucher.usage_limit) {
    return { valid: false, status: 400, message: 'Mã giảm giá đã hết lượt sử dụng!' };
  }
  if (amount < Number(voucher.min_order_amount)) {
    return {
      valid: false,
      status: 400,
      message: `Đơn hàng tối thiểu ${Number(voucher.min_order_amount).toLocaleString('vi-VN')} VNĐ mới áp dụng được mã này!`
    };
  }
  if (voucher.route_filter && voucher.route_filter.trim() !== '') {
    const normalizedRoute = String(routeName || '').toLowerCase();
    const filter = voucher.route_filter.trim().toLowerCase();
    if (!normalizedRoute.includes(filter)) {
      return {
        valid: false,
        status: 400,
        message: `Mã này chỉ áp dụng cho tuyến đường có điểm "${voucher.route_filter}"!`
      };
    }
  }

  let discountAmount = 0;
  if (voucher.discount_type === 'PERCENT') {
    discountAmount = (amount * Number(voucher.discount_value)) / 100;
    if (voucher.max_discount_amount && discountAmount > Number(voucher.max_discount_amount)) {
      discountAmount = Number(voucher.max_discount_amount);
    }
  } else {
    discountAmount = Number(voucher.discount_value);
  }

  // Không giảm vượt quá giá trị đơn hàng
  discountAmount = Math.min(discountAmount, amount);
  const finalAmount = Math.max(0, amount - discountAmount);

  return {
    valid: true,
    discount_amount: Math.round(discountAmount),
    original_amount: amount,
    final_amount: Math.round(finalAmount)
  };
}

// 1. Lấy danh sách mã giảm giá đang khả dụng
const getAvailableVouchers = async (req, res) => {
  const { route } = req.query;

  try {
    let query = `
      SELECT id, code, title, description, discount_type, discount_value,
             max_discount_amount, min_order_amount, route_filter,
             usage_limit, used_count, start_date, end_date
      FROM vouchers
      WHERE is_active = TRUE
        AND start_date <= NOW()
        AND end_date >= NOW()
        AND used_count < usage_limit
    `;
    const params = [];

    if (route) {
      query += ` AND (route_filter IS NULL OR route_filter = '' OR LOWER(?) LIKE CONCAT('%', LOWER(route_filter), '%'))`;
      params.push(route);
    }

    query += ' ORDER BY id DESC';
    const [rows] = await pool.query(query, params);

    return res.status(200).json({
      success: true,
      total: rows.length,
      data: rows
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi lấy danh sách voucher: ' + error.message
    });
  }
};

// 2. Kiểm tra & tính thử số tiền giảm của mã
const validateVoucher = async (req, res) => {
  const { code, order_amount, route_name } = req.body;

  if (!code || order_amount === undefined) {
    return res.status(400).json({
      success: false,
      message: 'Vui lòng cung cấp mã code và order_amount!'
    });
  }

  try {
    const [rows] = await pool.execute(
      'SELECT * FROM vouchers WHERE code = ?',
      [String(code).trim().toUpperCase()]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Mã giảm giá không tồn tại trên hệ thống!'
      });
    }

    const voucher = rows[0];
    const userId = req.user ? req.user.id : null;
    if (userId && Number(voucher.per_user_limit) > 0) {
      const [usageRows] = await pool.execute(
        'SELECT COUNT(*) AS used_by_user FROM voucher_usages WHERE voucher_id = ? AND user_id = ?',
        [voucher.id, userId]
      );
      if (Number(usageRows[0]?.used_by_user || 0) >= Number(voucher.per_user_limit)) {
        return res.status(400).json({
          success: false,
          message: `Bạn đã sử dụng voucher ${voucher.code} đủ ${voucher.per_user_limit} lần cho phép.`
        });
      }
    }
    const check = evaluateVoucher(voucher, order_amount, route_name);

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message
      });
    }

    return res.status(200).json({
      success: true,
      message: `Áp dụng thử mã ${voucher.code} hợp lệ! Giảm ${check.discount_amount.toLocaleString('vi-VN')} VNĐ.`,
      data: {
        voucher_id: voucher.id,
        code: voucher.code,
        title: voucher.title,
        allow_stack: false,
        original_amount: check.original_amount,
        discount_amount: check.discount_amount,
        final_amount: check.final_amount
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi kiểm tra voucher: ' + error.message
    });
  }
};

// 3. Áp dụng mã giảm giá vào đơn đặt vé (Ghi nhận lượt dùng bằng Transaction)
const applyVoucher = async (req, res) => {
  const { code, booking_code, order_amount, route_name } = req.body;
  const userId = req.user ? req.user.id : null;

  if (!code || !booking_code || order_amount === undefined) {
    return res.status(400).json({
      success: false,
      message: 'Vui lòng cung cấp code, booking_code và order_amount!'
    });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const normalizedCode = String(code).trim().toUpperCase();
    const [rows] = await connection.execute(
      'SELECT * FROM vouchers WHERE code = ? FOR UPDATE',
      [normalizedCode]
    );

    if (rows.length === 0) {
      await connection.rollback();
      return res.status(404).json({
        success: false,
        message: 'Mã giảm giá không tồn tại!'
      });
    }

    const voucher = rows[0];
    if (userId && Number(voucher.per_user_limit) > 0) {
      const [usageRows] = await connection.execute(
        'SELECT COUNT(*) AS used_by_user FROM voucher_usages WHERE voucher_id = ? AND user_id = ?',
        [voucher.id, userId]
      );
      if (Number(usageRows[0]?.used_by_user || 0) >= Number(voucher.per_user_limit)) {
        await connection.rollback();
        return res.status(400).json({
          success: false,
          message: `Bạn đã sử dụng voucher ${voucher.code} đủ ${voucher.per_user_limit} lần cho phép.`
        });
      }
    }
    const check = evaluateVoucher(voucher, order_amount, route_name);

    if (!check.valid) {
      await connection.rollback();
      return res.status(check.status).json({
        success: false,
        message: check.message
      });
    }

    // Mỗi booking_code chỉ được ghi nhận một voucher, bất kể mã voucher nào.
    const [existingUsage] = await connection.execute(
      'SELECT id, voucher_id, discount_amount FROM voucher_usages WHERE booking_code = ? LIMIT 1 FOR UPDATE',
      [String(booking_code).trim()]
    );

    if (existingUsage.length > 0) {
      if (Number(existingUsage[0].voucher_id) === Number(voucher.id)) {
        await connection.commit();
        const discount = Number(existingUsage[0].discount_amount || 0);
        return res.status(200).json({
          success: true,
          message: `Voucher ${voucher.code} đã được áp dụng cho đơn ${booking_code}.`,
          data: { voucher_id: voucher.id, code: voucher.code, booking_code, original_amount: Number(order_amount), discount_amount: discount, final_amount: Math.max(0, Number(order_amount) - discount) }
        });
      }
      await connection.rollback();
      return res.status(409).json({
        success: false,
        message: `Đơn vé ${booking_code} đã áp dụng voucher trước đó. Mỗi đơn chỉ được dùng một mã.`
      });
    }

    // Ghi lịch sử sử dụng & tăng used_count
    await connection.execute(
      `INSERT INTO voucher_usages (voucher_id, user_id, booking_code, discount_amount)
       VALUES (?, ?, ?, ?)`,
      [voucher.id, userId, booking_code, check.discount_amount]
    );

    await connection.execute(
      'UPDATE vouchers SET used_count = used_count + 1 WHERE id = ?',
      [voucher.id]
    );

    await connection.commit();

    return res.status(200).json({
      success: true,
      message: `Đã áp dụng mã ${voucher.code} cho đơn ${booking_code}!`,
      data: {
        voucher_id: voucher.id,
        code: voucher.code,
        booking_code,
        original_amount: check.original_amount,
        discount_amount: check.discount_amount,
        final_amount: check.final_amount
      }
    });
  } catch (error) {
    await connection.rollback();
    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi áp dụng voucher: ' + error.message
    });
  } finally {
    connection.release();
  }
};

// 4. Đổi điểm thưởng hội viên thành Voucher cá nhân (1.000 điểm = 50.000đ)
const redeemPointsToVoucher = async (req, res) => {
  const { points_to_redeem } = req.body;
  const userId = req.user.id;

  const points = Number(points_to_redeem);
  if (!points || points < 500) {
    return res.status(400).json({
      success: false,
      message: 'Số điểm quy đổi tối thiểu là 500 điểm (tương đương 25.000 VNĐ)!'
    });
  }

  if (!Number.isInteger(points)) {
    return res.status(400).json({
      success: false,
      message: 'Số điểm quy đổi phải là số nguyên!'
    });
  }

  // Tỷ lệ quy đổi: 1 điểm = 50 VNĐ
  const discountValue = points * 50;
  const generatedCode = `VIP${userId}-${Date.now().toString(36).toUpperCase().slice(-5)}`;
  const startDate = new Date();
  const endDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // Hạn 30 ngày

  const userServiceUrl = process.env.USER_SERVICE_URL || 'http://localhost:5001';
  const internalHeaders = {
    'Content-Type': 'application/json',
    'x-internal-key': process.env.INTERNAL_SERVICE_KEY || 'EcoBusInternalServiceSecret2026!@'
  };
  const changePoints = (points_change, description) =>
    fetch(`${userServiceUrl}/api/users/loyalty-points`, {
      method: 'POST',
      headers: internalHeaders,
      body: JSON.stringify({ user_id: userId, points_change, action_type: 'REDEEM_DISCOUNT', description })
    });

  // Bước 1: trừ điểm bên user-service (user-service kiểm tra số dư, từ chối nếu không đủ)
  try {
    const deductResp = await changePoints(-points, `Đổi ${points} điểm lấy voucher ${generatedCode}`);
    const deductData = await deductResp.json().catch(() => ({}));
    if (!deductResp.ok || deductData.success === false) {
      return res.status(deductResp.status === 400 ? 400 : 502).json({
        success: false,
        message: deductData.message || 'Không trừ được điểm hội viên, vui lòng thử lại!'
      });
    }
  } catch (err) {
    return res.status(502).json({
      success: false,
      message: 'Không kết nối được User Service để trừ điểm: ' + err.message
    });
  }

  // Bước 2: tạo voucher; nếu lỗi thì hoàn lại số điểm vừa trừ
  let result;
  try {
    [result] = await pool.execute(
      `INSERT INTO vouchers
       (code, title, description, discount_type, discount_value, min_order_amount, usage_limit, start_date, end_date, is_active)
       VALUES (?, ?, ?, 'FIXED', ?, 0, 1, ?, ?, TRUE)`,
      [
        generatedCode,
        `Voucher đổi điểm hội viên (${discountValue.toLocaleString('vi-VN')}đ)`,
        `Mã giảm giá cá nhân được quy đổi từ ${points} điểm thưởng (User #${userId})`,
        discountValue,
        startDate,
        endDate
      ]
    );
  } catch (error) {
    await changePoints(points, `Hoàn ${points} điểm do tạo voucher thất bại`).catch((e) =>
      console.error(`[Redeem] Không hoàn được ${points} điểm cho user ${userId}:`, e.message)
    );
    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi đổi điểm lấy voucher (điểm đã được hoàn lại): ' + error.message
    });
  }

  return res.status(201).json({
    success: true,
    message: `Quy đổi thành công ${points} điểm thành mã giảm giá ${generatedCode} trị giá ${discountValue.toLocaleString('vi-VN')} VNĐ!`,
    data: {
      voucher_id: result.insertId,
      code: generatedCode,
      discount_value: discountValue,
      points_used: points,
      expires_at: endDate
    }
  });
};

// 5. Admin tạo mã khuyến mãi mới
const createVoucher = async (req, res) => {
  const {
    code,
    title,
    description = '',
    discount_type,
    discount_value,
    max_discount_amount = null,
    min_order_amount = 0,
    route_filter = null,
    usage_limit = 100,
    per_user_limit = 1,
    start_date,
    end_date
  } = req.body;

  if (!code || !title || !discount_type || !discount_value || !start_date || !end_date) {
    return res.status(400).json({
      success: false,
      message: 'Vui lòng cung cấp đủ: code, title, discount_type, discount_value, start_date, end_date!'
    });
  }

  try {
    const normalizedCode = String(code).trim().toUpperCase();
    const [result] = await pool.execute(
      `INSERT INTO vouchers
       (code, title, description, discount_type, discount_value, max_discount_amount, min_order_amount, route_filter, usage_limit, per_user_limit, allow_stack, start_date, end_date, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, TRUE)`,
      [
        normalizedCode,
        title,
        description,
        discount_type,
        discount_value,
        max_discount_amount || null,
        min_order_amount || 0,
        route_filter || null,
        usage_limit || 100,
        Math.max(0, Number(per_user_limit) || 0),
        start_date,
        end_date
      ]
    );

    return res.status(201).json({
      success: true,
      message: `Đã tạo mã khuyến mãi ${normalizedCode} thành công!`,
      data: { id: result.insertId, code: normalizedCode, title }
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: 'Mã voucher này đã tồn tại trên hệ thống!'
      });
    }
    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi tạo voucher: ' + error.message
    });
  }
};

// 6. Admin vô hiệu hóa mã khuyến mãi
const deactivateVoucher = async (req, res) => {
  const { id } = req.params;

  try {
    const [result] = await pool.execute(
      'UPDATE vouchers SET is_active = FALSE WHERE id = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy mã khuyến mãi cần vô hiệu hóa!'
      });
    }

    return res.status(200).json({
      success: true,
      message: `Đã vô hiệu hóa mã khuyến mãi #${id} thành công!`
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi vô hiệu hóa voucher: ' + error.message
    });
  }
};


// 7. Admin cập nhật thông tin voucher (giữ nguyên lượt đã sử dụng và lịch sử)
const updateVoucher = async (req, res) => {
  const { id } = req.params;
  const {
    code, title, description = '', discount_type, discount_value,
    max_discount_amount = null, min_order_amount = 0, route_filter = null,
    usage_limit, per_user_limit = 1, start_date, end_date
  } = req.body;

  if (!code || !title || !['PERCENT', 'FIXED'].includes(discount_type) ||
      discount_value === undefined || !start_date || !end_date || usage_limit === undefined) {
    return res.status(400).json({
      success: false,
      message: 'Vui lòng cung cấp đầy đủ thông tin voucher hợp lệ!'
    });
  }

  const value = Number(discount_value);
  const limit = Number(usage_limit);
  const perUserLimit = Math.max(0, Number(per_user_limit) || 0);
  if (!Number.isFinite(value) || value <= 0 || !Number.isInteger(limit) || limit <= 0 ||
      (discount_type === 'PERCENT' && value > 100) ||
      (max_discount_amount !== null && max_discount_amount !== '' && Number(max_discount_amount) < 0) ||
      Number(min_order_amount) < 0 || new Date(start_date) >= new Date(end_date)) {
    return res.status(400).json({
      success: false,
      message: 'Giá trị giảm, giới hạn lượt, số tiền tối thiểu hoặc thời hạn không hợp lệ!'
    });
  }

  try {
    const [existingRows] = await pool.execute(
      'SELECT id, used_count FROM vouchers WHERE id = ?', [id]
    );
    if (!existingRows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy voucher cần cập nhật!' });
    }
    if (limit < Number(existingRows[0].used_count)) {
      return res.status(400).json({
        success: false,
        message: `Giới hạn lượt dùng không thể nhỏ hơn số lượt đã sử dụng (${existingRows[0].used_count}).`
      });
    }

    const normalizedCode = String(code).trim().toUpperCase();
    const [result] = await pool.execute(
      `UPDATE vouchers SET
        code = ?, title = ?, description = ?, discount_type = ?, discount_value = ?,
        max_discount_amount = ?, min_order_amount = ?, route_filter = ?, usage_limit = ?,
        per_user_limit = ?, start_date = ?, end_date = ?
       WHERE id = ?`,
      [
        normalizedCode, String(title).trim(), description, discount_type, value,
        max_discount_amount === '' ? null : (max_discount_amount || null),
        Number(min_order_amount || 0), route_filter || null, limit,
        perUserLimit, start_date, end_date, id
      ]
    );

    return res.status(200).json({
      success: true,
      message: `Đã cập nhật voucher ${normalizedCode} thành công!`,
      data: { id: Number(id), code: normalizedCode, title: String(title).trim() }
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, message: 'Mã voucher này đã tồn tại trên hệ thống!' });
    }
    return res.status(500).json({
      success: false,
      message: 'Lỗi server khi cập nhật voucher: ' + error.message
    });
  }
};

const getAdminVouchers = async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT id, code, title, description, discount_type, discount_value,
             max_discount_amount, min_order_amount, route_filter,
             usage_limit, per_user_limit, used_count, start_date, end_date, is_active, created_at
      FROM vouchers ORDER BY created_at DESC, id DESC
    `);
    const [usageRows] = await pool.query(`
      SELECT COUNT(*) AS total_used, COALESCE(SUM(discount_amount), 0) AS total_discount
      FROM voucher_usages
    `);
    const now = new Date();
    const summary = {
      total: rows.length,
      active: 0,
      expired: 0,
      exhausted: 0,
      inactive: 0,
      upcoming: 0,
      used: Number(usageRows[0]?.total_used || 0),
      discountTotal: Number(usageRows[0]?.total_discount || 0),
    };
    for (const voucher of rows) {
      if (!voucher.is_active) summary.inactive++;
      else if (now < new Date(voucher.start_date)) summary.upcoming++;
      else if (now > new Date(voucher.end_date)) summary.expired++;
      else if (Number(voucher.used_count) >= Number(voucher.usage_limit))
        summary.exhausted++;
      else summary.active++;
    }
    return res.status(200).json({ success: true, data: rows, summary });
  } catch (error) {
    console.error("Admin get vouchers error:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy danh sách voucher.",
    });
  }
};

module.exports = {
  getAvailableVouchers,
  validateVoucher,
  applyVoucher,
  redeemPointsToVoucher,
  createVoucher,
  updateVoucher,
  deactivateVoucher,
  getAdminVouchers
};
