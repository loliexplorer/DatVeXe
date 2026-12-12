const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const swaggerUi = require('swagger-ui-express');

dotenv.config();

const { pool, testConnection } = require('./config/db');
const swaggerSpec = require('./config/swagger');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');

const app = express();
const PORT = process.env.PORT || 5001;

// Middlewares
app.use(cors());
app.use(express.json());

// 1. Endpoint Kiểm tra sức khỏe dịch vụ (Health Check)
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'user-service',
    timestamp: new Date().toISOString()
  });
});

// 2. Tài liệu Swagger UI / OpenAPI 3.0
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customSiteTitle: 'User & Auth Service API Docs',
  customCss: '.swagger-ui .topbar { display: none }'
}));

// 3. Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);

// 4. Xử lý đường dẫn không tồn tại (404)
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Đường dẫn [${req.method}] ${req.originalUrl} không tồn tại trên user-service!`
  });
});

// Tự động đồng bộ schema (idempotent) cho các máy đang dùng user_db bản cũ
async function ensureUserSchema() {
  const dbName = process.env.DB_NAME || 'user_db';
  try {
    const [cols] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'deleted_at'`,
      [dbName]
    );
    if (cols.length === 0) {
      await pool.query('ALTER TABLE users ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL AFTER is_active');
      console.log('🛠️ [user-service] Auto-migrated: added users.deleted_at');
    }

    const [lhCols] = await pool.query(
      `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'loyalty_history' AND COLUMN_NAME = 'action_type'`,
      [dbName]
    );
    const colType = String(lhCols[0]?.COLUMN_TYPE || '');
    if (colType && !colType.includes('ADMIN_ADJUSTMENT')) {
      await pool.query(
        "ALTER TABLE loyalty_history MODIFY COLUMN action_type ENUM('WELCOME_BONUS', 'TRIP_REWARD', 'REDEEM_DISCOUNT', 'TIER_UPGRADE', 'ADMIN_ADJUSTMENT') NOT NULL"
      );
      console.log('🛠️ [user-service] Auto-migrated: added ADMIN_ADJUSTMENT to loyalty_history.action_type');
    }
  } catch (err) {
    console.error('⚠️ [user-service] Auto-migrate warning:', err.message);
  }
}

// 5. Khởi động máy chủ & Kiểm tra kết nối CSDL
async function startServer() {
  await testConnection();
  await ensureUserSchema();
  
  app.listen(PORT, () => {
    console.log(`🚀 [user-service] đang chạy tại: http://localhost:${PORT}`);
    console.log(`📖 [Swagger UI] Xem tài liệu API tại: http://localhost:${PORT}/api-docs`);
  });
}

startServer();
