const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const swaggerUi = require('swagger-ui-express');

dotenv.config();

const { pool, testConnection } = require('./config/db');
const swaggerSpec = require('./config/swagger');
const stationRoutes = require('./routes/stationRoutes');
const tripRoutes = require('./routes/tripRoutes');
const scheduleRoutes = require('./routes/scheduleRoutes');
const scheduleController = require('./controllers/scheduleController');

const app = express();
const PORT = process.env.PORT || 5002;

// Middlewares
app.use(cors());
app.use(express.json());

// 1. Health Check Endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'trip-service',
    timestamp: new Date().toISOString()
  });
});

// 2. Swagger UI / OpenAPI 3.0 Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customSiteTitle: 'Trip & Route Service API Docs',
  customCss: '.swagger-ui .topbar { display: none }'
}));

// 3. Mount Routes
app.use('/api', stationRoutes);
app.use('/api', tripRoutes);
app.use('/api', scheduleRoutes);

// 4. 404 Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Đường dẫn [${req.method}] ${req.originalUrl} không tồn tại trên trip-service!`
  });
});

// Tự động tạo bảng lưu vị trí GPS trực tiếp (idempotent) cho các DB chưa chạy lại SQL
async function ensureTripLiveLocationTable() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS trip_live_locations (
        trip_id INT PRIMARY KEY,
        driver_id INT NULL,
        latitude DECIMAL(10, 7) NOT NULL,
        longitude DECIMAL(10, 7) NOT NULL,
        speed_kmh DECIMAL(5, 2) NOT NULL DEFAULT 0,
        heading DECIMAL(5, 2) NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_live_loc_trip FOREIGN KEY (trip_id) REFERENCES trips (id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  } catch (err) {
    console.error('⚠️ [trip-service] Auto-migrate trip_live_locations warning:', err.message);
  }
}

// Tự động bổ sung cột sơ đồ ghế (row_position, position_index) cho DB cũ
async function ensureSeatLayoutColumns() {
  try {
    const dbName = process.env.DB_NAME || 'trip_db';
    const [cols] = await pool.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'seats' AND COLUMN_NAME IN ('row_position', 'position_index')`,
      [dbName]
    );
    const existing = new Set(cols.map((c) => c.COLUMN_NAME));
    let migrated = false;
    if (!existing.has('row_position')) {
      await pool.query("ALTER TABLE seats ADD COLUMN row_position ENUM('LEFT', 'CENTER', 'RIGHT') NOT NULL DEFAULT 'LEFT' AFTER seat_type");
      migrated = true;
    }
    if (!existing.has('position_index')) {
      await pool.query("ALTER TABLE seats ADD COLUMN position_index INT NOT NULL DEFAULT 1 AFTER row_position");
      migrated = true;
    }
    if (migrated) {
      // Sắp xếp lại sơ đồ 3 dãy (4 Trái, 2 Giữa, 4 Phải) cho xe giường nằm mẫu A01..A10, B01..B10
      const seatLayoutMap = [
        ['A01', 'LEFT', 1], ['A02', 'LEFT', 2], ['A03', 'LEFT', 3], ['A04', 'LEFT', 4],
        ['A05', 'CENTER', 1], ['A06', 'CENTER', 2],
        ['A07', 'RIGHT', 1], ['A08', 'RIGHT', 2], ['A09', 'RIGHT', 3], ['A10', 'RIGHT', 4],
        ['B01', 'LEFT', 1], ['B02', 'LEFT', 2], ['B03', 'LEFT', 3], ['B04', 'LEFT', 4],
        ['B05', 'CENTER', 1], ['B06', 'CENTER', 2],
        ['B07', 'RIGHT', 1], ['B08', 'RIGHT', 2], ['B09', 'RIGHT', 3], ['B10', 'RIGHT', 4],
      ];
      for (const [code, pos, idx] of seatLayoutMap) {
        await pool.query('UPDATE seats SET row_position = ?, position_index = ? WHERE bus_id = 1 AND seat_code = ?', [pos, idx, code]);
      }
      console.log('🛠️ [trip-service] Auto-migrated: added seats.row_position & position_index');
    }
  } catch (err) {
    console.error('⚠️ [trip-service] Auto-migrate seats layout warning:', err.message);
  }
}

// 5. Khởi động server
async function startServer() {
  await testConnection();
  await ensureTripLiveLocationTable();
  await ensureSeatLayoutColumns();
  try {
    await scheduleController.ensureScheduleSchema();
    const initialGeneration = await scheduleController.generateUpcomingTrips();
    console.log(`🗓️ [trip-service] Auto-generated ${initialGeneration.created || 0} upcoming trips (30-day window).`);
  } catch (err) {
    console.error('⚠️ [trip-service] Schedule auto-generation warning:', err.message);
  }

  app.listen(PORT, () => {
    console.log(`🚀 [trip-service] đang chạy tại: http://localhost:${PORT}`);
    console.log(`📖 [Swagger UI] Xem tài liệu API tại: http://localhost:${PORT}/api-docs`);
  });

  // Duy trì cửa sổ mở bán 30 ngày; bổ sung chuyến mới mỗi 6 giờ.
  const scheduleTimer = setInterval(() => {
    scheduleController.generateUpcomingTrips()
      .then((result) => console.log(`🗓️ [trip-service] Schedule refresh: +${result.created || 0} trips, ${result.skipped || 0} skipped.`))
      .catch((err) => console.error('⚠️ [trip-service] Schedule refresh failed:', err.message));
  }, 6 * 60 * 60 * 1000);
  if (scheduleTimer.unref) scheduleTimer.unref();
}

startServer();
