const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'dispatch_db',
  port: Number(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: 10,
  // Trả cột DATE (shift_date) dạng chuỗi 'YYYY-MM-DD'; mặc định mysql2 tạo Date lúc 00:00 giờ máy,
  // khi JSON hóa sang UTC sẽ bị lùi 1 ngày ở múi giờ Việt Nam (UTC+7)
  dateStrings: ['DATE'],
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0
});

pool.getConnection()
  .then(conn => {
    console.log('✅ [dispatch-service] Connected to MySQL: dispatch_db successfully.');
    conn.release();
  })
  .catch(err => {
    console.error('❌ [dispatch-service] MySQL connection failed:', err.message);
  });

module.exports = pool;
