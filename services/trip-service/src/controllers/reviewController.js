const { pool } = require("../config/db");

// 1. [GET] /api/trips/:id/reviews - Lấy danh sách đánh giá của chuyến xe
async function getTripReviews(req, res) {
  try {
    const tripId = parseInt(req.params.id, 10);

    const [reviews] = await pool.query(
      `SELECT id, trip_id, user_id, customer_name, rating, comment, created_at
       FROM reviews
       WHERE trip_id = ?
       ORDER BY created_at DESC`,
      [tripId],
    );

    let avgRating = 5.0;
    if (reviews.length > 0) {
      const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
      avgRating = parseFloat((sum / reviews.length).toFixed(1));
    }

    return res.status(200).json({
      success: true,
      data: {
        trip_id: tripId,
        average_rating: avgRating,
        total_reviews: reviews.length,
        reviews: reviews,
      },
    });
  } catch (error) {
    console.error("Lỗi getTripReviews:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi lấy danh sách đánh giá.",
    });
  }
}

// 2. [POST] /api/trips/:id/reviews - Viết đánh giá cho chuyến xe
async function createTripReview(req, res) {
  try {
    const tripId = parseInt(req.params.id, 10);
    const { rating, comment, customer_name } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: "Số sao đánh giá phải từ 1 đến 5 sao!",
      });
    }

    // Bắt buộc đăng nhập: reviews.user_id là NOT NULL, không gán đánh giá của khách vãng lai cho một user khác
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        message: "Vui lòng đăng nhập để gửi đánh giá chuyến xe!",
      });
    }
    const userId = req.user.id;

    // Token mới có fullName; token cũ thì tra tên trong user_db
    let authorName = (
      req.user?.fullName ||
      req.user?.full_name ||
      ""
    ).trim();
    if (!authorName) {
      try {
        const [users] = await pool.query(
          "SELECT full_name FROM user_db.users WHERE id = ?",
          [userId],
        );
        authorName = String(users[0]?.full_name || "").trim();
      } catch (lookupErr) {
        console.warn("Không tra được tên người đánh giá:", lookupErr.message);
      }
    }
    authorName = String(authorName || customer_name || "Hành khách GreenC").trim();

    const [result] = await pool.query(
      `INSERT INTO reviews (trip_id, user_id, customer_name, rating, comment, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [
        tripId,
        userId,
        authorName.trim(),
        parseInt(rating, 10),
        comment ? comment.trim() : "",
      ],
    );

    return res.status(201).json({
      success: true,
      message: "Cảm ơn bạn đã gửi đánh giá cho chuyến xe!",
      data: {
        id: result.insertId,
        trip_id: tripId,
        user_id: userId,
        customer_name: authorName,
        rating: parseInt(rating, 10),
        comment: comment ? comment.trim() : "",
        created_at: new Date(),
      },
    });
  } catch (error) {
    console.error("Lỗi createTripReview:", error);
    return res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi tạo đánh giá.",
    });
  }
}

// 3. [GET] /api/admin/reviews - Danh sách đánh giá toàn hệ thống dành cho Admin
async function getAllReviews(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      100,
      Math.max(1, parseInt(req.query.limit, 10) || 20),
    );
    const offset = (page - 1) * limit;
    const rating = req.query.rating ? parseInt(req.query.rating, 10) : null;
    const tripId = req.query.trip_id ? parseInt(req.query.trip_id, 10) : null;
    const search = String(req.query.search || "").trim();

    if (
      rating !== null &&
      (!Number.isInteger(rating) || rating < 1 || rating > 5)
    ) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Bộ lọc số sao phải nằm trong khoảng 1 đến 5.",
        });
    }

    const conditions = [];
    const params = [];
    if (rating !== null) {
      conditions.push("r.rating = ?");
      params.push(rating);
    }
    if (tripId !== null && Number.isInteger(tripId)) {
      conditions.push("r.trip_id = ?");
      params.push(tripId);
    }
    if (search) {
      conditions.push(
        "(r.customer_name LIKE ? OR r.comment LIKE ? OR CAST(r.trip_id AS CHAR) LIKE ?)",
      );
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS total FROM reviews r ${whereClause}`,
      params,
    );
    const [rows] = await pool.query(
      `SELECT r.id, r.trip_id, r.user_id, r.customer_name, r.rating, r.comment, r.created_at,
              t.departure_time, t.arrival_time, t.status AS trip_status,
              CONCAT(origin.name, ' (', origin.city, ') → ', destination.name, ' (', destination.city, ')') AS route_name
       FROM reviews r
       LEFT JOIN trips t ON t.id = r.trip_id
       LEFT JOIN routes rt ON rt.id = t.route_id
       LEFT JOIN stations origin ON origin.id = rt.origin_station_id
       LEFT JOIN stations destination ON destination.id = rt.destination_station_id
       ${whereClause}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    const [[summary]] = await pool.query(
      `SELECT COUNT(*) AS total_reviews, ROUND(AVG(rating), 1) AS average_rating,
              SUM(rating = 5) AS five_star, SUM(rating = 4) AS four_star,
              SUM(rating = 3) AS three_star, SUM(rating = 2) AS two_star,
              SUM(rating = 1) AS one_star
       FROM reviews`,
    );

    return res.status(200).json({
      success: true,
      data: rows,
      summary: {
        total_reviews: Number(summary.total_reviews || 0),
        average_rating: Number(summary.average_rating || 0),
        distribution: {
          5: Number(summary.five_star || 0),
          4: Number(summary.four_star || 0),
          3: Number(summary.three_star || 0),
          2: Number(summary.two_star || 0),
          1: Number(summary.one_star || 0),
        },
      },
      pagination: {
        page,
        limit,
        total: Number(countRow.total || 0),
        total_pages: Math.ceil(Number(countRow.total || 0) / limit),
      },
    });
  } catch (error) {
    console.error("Lỗi getAllReviews:", error);
    return res
      .status(500)
      .json({ success: false, message: "Không thể tải danh sách đánh giá." });
  }
}

module.exports = {
  getTripReviews,
  createTripReview,
  getAllReviews,
};
