const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./config/swagger');
const pool = require('./config/db');
require('dotenv').config();

const voucherRoutes = require('./routes/voucherRoutes');

const app = express();
const PORT = process.env.PORT || 5006;

app.use(cors());
app.use(express.json());

// Swagger UI Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'UP',
    service: 'voucher-service',
    timestamp: new Date().toISOString()
  });
});

// Service API Routes
app.use('/api/vouchers', voucherRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Không tìm thấy API route được yêu cầu trên voucher-service.'
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Unhandled Error in voucher-service:', err);
  res.status(500).json({
    success: false,
    message: 'Lỗi máy chủ nội bộ: ' + err.message
  });
});

// Tự động đồng bộ schema (idempotent) cho voucher_db bản cũ
async function ensureVoucherSchema() {
  const dbName = process.env.DB_NAME || 'voucher_db';
  try {
    const [cols] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'vouchers' AND COLUMN_NAME IN ('per_user_limit', 'allow_stack')`,
      [dbName]
    );
    const existing = new Set(cols.map((c) => c.COLUMN_NAME));
    if (!existing.has('per_user_limit')) {
      await pool.query('ALTER TABLE vouchers ADD COLUMN per_user_limit INT NOT NULL DEFAULT 1 AFTER usage_limit');
      console.log('🛠️ [voucher-service] Auto-migrated: added vouchers.per_user_limit');
    }
    if (!existing.has('allow_stack')) {
      await pool.query('ALTER TABLE vouchers ADD COLUMN allow_stack BOOLEAN NOT NULL DEFAULT FALSE AFTER used_count');
      console.log('🛠️ [voucher-service] Auto-migrated: added vouchers.allow_stack');
    }
  } catch (err) {
    console.error('⚠️ [voucher-service] Auto-migrate warning:', err.message);
  }
}

app.listen(PORT, async () => {
  await ensureVoucherSchema();
  console.log(`🚀 [voucher-service] is running on http://localhost:${PORT}`);
  console.log(`📑 [voucher-service] Swagger UI documentation: http://localhost:${PORT}/api-docs`);
});
