-- DANGER: destructive reset. All existing data in all 8 databases will be lost.
-- SQL reset hệ thống GreenC về trạng thái ban đầu.
-- Sau khi khởi tạo, hệ thống chỉ có tài khoản Admin mặc định.
-- Các dữ liệu vận hành như tài khoản khách hàng, tài xế, tuyến xe, điểm đón/trả, xe, sơ đồ ghế, lịch chạy và chuyến xe sẽ do Admin tạo và quản lý trong quá trình vận hành.
-- MySQL 8.0+ / 8.4
SET FOREIGN_KEY_CHECKS = 0;
DROP DATABASE IF EXISTS `analytic_db`;
DROP DATABASE IF EXISTS `dispatch_db`;
DROP DATABASE IF EXISTS `voucher_db`;
DROP DATABASE IF EXISTS `notification_db`;
DROP DATABASE IF EXISTS `payment_db`;
DROP DATABASE IF EXISTS `booking_db`;
DROP DATABASE IF EXISTS `trip_db`;
DROP DATABASE IF EXISTS `user_db`;
SET FOREIGN_KEY_CHECKS = 1;


-- GreenC: initialize all 8 databases with schema only.
-- Creates structures and constraints; inserts NO users, routes, buses, trips,
-- bookings, payments, vouchers, notifications, or sample analytics.
-- MySQL 8.0+ / 8.4
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- GreenC schema initialization (empty operational databases)
-- Schema-only initialization. No business/demo records are inserted.
-- MySQL 8.0+ / 8.4
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Dumping database structure for user_db
CREATE DATABASE IF NOT EXISTS `user_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `user_db`;

-- Dumping structure for table user_db.driver_profiles
CREATE TABLE IF NOT EXISTS `driver_profiles` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `license_number` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `experience_years` int DEFAULT '1',
  `status` enum('ACTIVE','ON_LEAVE','INACTIVE') COLLATE utf8mb4_unicode_ci DEFAULT 'ACTIVE',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_id` (`user_id`),
  UNIQUE KEY `license_number` (`license_number`),
  CONSTRAINT `fk_driver_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table user_db.loyalty_history
CREATE TABLE IF NOT EXISTS `loyalty_history` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `points_change` int NOT NULL COMMENT 'Dương là tích điểm, âm là tiêu điểm',
  `action_type` enum('WELCOME_BONUS','TRIP_REWARD','REDEEM_DISCOUNT','TIER_UPGRADE','ADMIN_ADJUSTMENT') COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_loyalty_user` (`user_id`),
  CONSTRAINT `fk_loyalty_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table user_db.roles
CREATE TABLE IF NOT EXISTS `roles` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table user_db.users
CREATE TABLE IF NOT EXISTS `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `role_id` int NOT NULL,
  `full_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `avatar_url` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `membership_tier` enum('BRONZE','SILVER','GOLD') COLLATE utf8mb4_unicode_ci DEFAULT 'BRONZE',
  `loyalty_points` int DEFAULT '0',
  `is_active` tinyint(1) DEFAULT '1',
  `deleted_at` datetime DEFAULT NULL,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `phone` (`phone`),
  KEY `fk_users_role` (`role_id`),
  CONSTRAINT `fk_users_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 1;

-- SYSTEM SEED: roles and the first administrator only.
-- Login: admin@vexere.com | Password: Password123@ | Phone: 0901000001
-- BCrypt hash generated for Password123@ (compatible with the existing $2a$10 backend hashes).
USE `user_db`;
INSERT INTO `roles` (`id`, `name`, `description`) VALUES
  (1, 'ADMIN', 'Quản trị viên toàn hệ thống'),
  (2, 'CUSTOMER', 'Khách hàng đặt vé'),
  (3, 'DRIVER', 'Tài xế / Nhân viên phụ trách chuyến xe')
ON DUPLICATE KEY UPDATE `description` = VALUES(`description`);

INSERT INTO `users` (`id`, `role_id`, `full_name`, `email`, `phone`, `password_hash`, `membership_tier`, `loyalty_points`, `is_active`) VALUES
  (1, 1, 'Nguyễn Quản Trị', 'admin@vexere.com', '0901000001', '$2a$10$xfhIOT/H2nw1SyK70WgAreTj6gkxAuYCp4CUs26./jLskPns1gCc.', 'GOLD', 0, 1)
ON DUPLICATE KEY UPDATE
  `role_id` = VALUES(`role_id`),
  `full_name` = VALUES(`full_name`),
  `password_hash` = VALUES(`password_hash`),
  `is_active` = 1,
  `deleted_at` = NULL;


-- GreenC schema initialization (empty operational databases)
-- Schema-only initialization. No business/demo records are inserted.
-- MySQL 8.0+ / 8.4
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Dumping database structure for trip_db
CREATE DATABASE IF NOT EXISTS `trip_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `trip_db`;

-- Dumping structure for table trip_db.buses
CREATE TABLE IF NOT EXISTS `buses` (
  `id` int NOT NULL AUTO_INCREMENT,
  `plate_number` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `bus_type` enum('SEAT','SLEEPER','LIMOUSINE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'SLEEPER',
  `floor_count` int NOT NULL DEFAULT '1',
  `total_seats` int NOT NULL,
  `status` enum('ACTIVE','MAINTENANCE') COLLATE utf8mb4_unicode_ci DEFAULT 'ACTIVE',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `plate_number` (`plate_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table trip_db.reviews
CREATE TABLE IF NOT EXISTS `reviews` (
  `id` int NOT NULL AUTO_INCREMENT,
  `trip_id` int NOT NULL,
  `user_id` int NOT NULL,
  `customer_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `rating` tinyint NOT NULL,
  `comment` text COLLATE utf8mb4_unicode_ci,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_review_trip` (`trip_id`),
  CONSTRAINT `fk_review_trip` FOREIGN KEY (`trip_id`) REFERENCES `trips` (`id`) ON DELETE CASCADE,
  CONSTRAINT `reviews_chk_1` CHECK (((`rating` >= 1) and (`rating` <= 5)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table trip_db.routes
CREATE TABLE IF NOT EXISTS `routes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `origin_station_id` int NOT NULL,
  `destination_station_id` int NOT NULL,
  `distance_km` decimal(6,2) NOT NULL,
  `estimated_hours` decimal(4,2) NOT NULL,
  `base_price` decimal(10,2) NOT NULL,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_route_origin` (`origin_station_id`),
  KEY `fk_route_dest` (`destination_station_id`),
  CONSTRAINT `fk_route_dest` FOREIGN KEY (`destination_station_id`) REFERENCES `stations` (`id`),
  CONSTRAINT `fk_route_origin` FOREIGN KEY (`origin_station_id`) REFERENCES `stations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table trip_db.seats
CREATE TABLE IF NOT EXISTS `seats` (
  `id` int NOT NULL AUTO_INCREMENT,
  `bus_id` int NOT NULL,
  `seat_code` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `floor_number` int NOT NULL DEFAULT '1',
  `seat_type` enum('STANDARD','VIP') COLLATE utf8mb4_unicode_ci DEFAULT 'STANDARD',
  `row_position` enum('LEFT','CENTER','RIGHT') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'LEFT',
  `position_index` int NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_bus_seat` (`bus_id`,`seat_code`),
  CONSTRAINT `fk_seat_bus` FOREIGN KEY (`bus_id`) REFERENCES `buses` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table trip_db.stations
CREATE TABLE IF NOT EXISTS `stations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `city` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `address` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table trip_db.trips
CREATE TABLE IF NOT EXISTS `trips` (
  `id` int NOT NULL AUTO_INCREMENT,
  `route_id` int NOT NULL,
  `bus_id` int NOT NULL,
  `driver_id` int NOT NULL,
  `schedule_id` int DEFAULT NULL,
  `departure_time` datetime NOT NULL,
  `arrival_time` datetime NOT NULL,
  `price` decimal(10,2) NOT NULL,
  `status` enum('SCHEDULED','DEPARTED','COMPLETED','CANCELLED') COLLATE utf8mb4_unicode_ci DEFAULT 'SCHEDULED',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  `cancel_reason` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cancelled_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_trip_schedule_departure` (`schedule_id`,`departure_time`),
  KEY `fk_trip_route` (`route_id`),
  KEY `fk_trip_bus` (`bus_id`),
  CONSTRAINT `fk_trip_bus` FOREIGN KEY (`bus_id`) REFERENCES `buses` (`id`),
  CONSTRAINT `fk_trip_route` FOREIGN KEY (`route_id`) REFERENCES `routes` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table trip_db.trip_live_locations
CREATE TABLE IF NOT EXISTS `trip_live_locations` (
  `trip_id` int NOT NULL,
  `driver_id` int DEFAULT NULL,
  `latitude` decimal(10,7) NOT NULL,
  `longitude` decimal(10,7) NOT NULL,
  `speed_kmh` decimal(5,2) NOT NULL DEFAULT '0.00',
  `heading` decimal(5,2) DEFAULT NULL,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`trip_id`),
  CONSTRAINT `fk_live_loc_trip` FOREIGN KEY (`trip_id`) REFERENCES `trips` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table trip_db.trip_live_locations: ~0 rows (approximately)

-- Dumping structure for table trip_db.trip_schedules
CREATE TABLE IF NOT EXISTS `trip_schedules` (
  `id` int NOT NULL AUTO_INCREMENT,
  `route_id` int NOT NULL,
  `departure_time` time NOT NULL,
  `weekdays` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '0,1,2,3,4,5,6' COMMENT '0=CN, 1=T2, ..., 6=T7',
  `effective_from` date NOT NULL,
  `effective_until` date DEFAULT NULL,
  `bus_type` enum('SEAT','SLEEPER','LIMOUSINE') COLLATE utf8mb4_unicode_ci DEFAULT NULL COMMENT 'NULL = mọi loại xe phù hợp',
  `price` decimal(10,2) DEFAULT NULL COMMENT 'NULL = dùng routes.base_price',
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_by` int DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_schedule_active_dates` (`is_active`,`effective_from`,`effective_until`),
  KEY `fk_schedule_route` (`route_id`),
  CONSTRAINT `fk_schedule_route` FOREIGN KEY (`route_id`) REFERENCES `routes` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 1;


-- GreenC schema initialization (empty operational databases)
-- Schema-only initialization. No business/demo records are inserted.
-- MySQL 8.0+ / 8.4
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Dumping database structure for booking_db
CREATE DATABASE IF NOT EXISTS `booking_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `booking_db`;

-- Dumping structure for table booking_db.bookings
CREATE TABLE IF NOT EXISTS `bookings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `booking_code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` int DEFAULT NULL,
  `customer_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `customer_phone` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `customer_email` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `trip_id` int NOT NULL,
  `total_seats` int NOT NULL DEFAULT '1',
  `total_amount` decimal(10,2) NOT NULL,
  `status` enum('PENDING','CONFIRMED','CANCELLED') COLLATE utf8mb4_unicode_ci DEFAULT 'PENDING',
  `refundable_until` datetime DEFAULT NULL,
  `points_awarded` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `booking_code` (`booking_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table booking_db.seat_locks
CREATE TABLE IF NOT EXISTS `seat_locks` (
  `id` int NOT NULL AUTO_INCREMENT,
  `trip_id` int NOT NULL,
  `seat_code` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `session_id` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `expires_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_lock_trip_seat` (`trip_id`,`seat_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table booking_db.seat_locks: ~0 rows (approximately)

-- Dumping structure for table booking_db.tickets
CREATE TABLE IF NOT EXISTS `tickets` (
  `id` int NOT NULL AUTO_INCREMENT,
  `booking_id` int NOT NULL,
  `trip_id` int NOT NULL,
  `seat_code` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `passenger_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ticket_price` decimal(10,2) NOT NULL,
  `qr_code` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `check_in_status` enum('UNCHECKED','CHECKED_IN') COLLATE utf8mb4_unicode_ci DEFAULT 'UNCHECKED',
  `seat_active` tinyint DEFAULT '1',
  `checked_in_at` datetime DEFAULT NULL,
  `checked_in_by` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `qr_code` (`qr_code`),
  UNIQUE KEY `uk_trip_seat` (`trip_id`,`seat_code`,`seat_active`),
  KEY `fk_ticket_booking` (`booking_id`),
  CONSTRAINT `fk_ticket_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 1;


-- GreenC schema initialization (empty operational databases)
-- Schema-only initialization. No business/demo records are inserted.
-- MySQL 8.0+ / 8.4
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Dumping database structure for payment_db
CREATE DATABASE IF NOT EXISTS `payment_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `payment_db`;

-- Dumping structure for table payment_db.payments
CREATE TABLE IF NOT EXISTS `payments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `booking_id` int NOT NULL,
  `booking_code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `payment_method` enum('VNPAY','MOMO','CASH','BANK_TRANSFER') COLLATE utf8mb4_unicode_ci NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `status` enum('PENDING','SUCCESS','FAILED','REFUNDED') COLLATE utf8mb4_unicode_ci DEFAULT 'PENDING',
  `transaction_id` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `paid_at` datetime DEFAULT NULL,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table payment_db.payment_logs
CREATE TABLE IF NOT EXISTS `payment_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `payment_id` int NOT NULL,
  `gateway_response` text COLLATE utf8mb4_unicode_ci,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_log_payment` (`payment_id`),
  CONSTRAINT `fk_log_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 1;


-- GreenC schema initialization (empty operational databases)
-- Schema-only initialization. No business/demo records are inserted.
-- MySQL 8.0+ / 8.4
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Dumping database structure for notification_db
CREATE DATABASE IF NOT EXISTS `notification_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `notification_db`;

-- Dumping structure for table notification_db.notifications
CREATE TABLE IF NOT EXISTS `notifications` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int DEFAULT NULL,
  `booking_code` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `recipient_email` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `recipient_phone` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `type` enum('BOOKING_CONFIRM','REFUND_NOTICE','TRIP_REMINDER','DISPATCH_ALERT','SYSTEM') COLLATE utf8mb4_unicode_ci NOT NULL,
  `channel` enum('EMAIL','SMS','IN_APP') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'EMAIL',
  `subject` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('PENDING','SENT','FAILED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `preview_url` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `error_message` text COLLATE utf8mb4_unicode_ci,
  `sent_at` datetime DEFAULT NULL,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 1;


-- GreenC schema initialization (empty operational databases)
-- Schema-only initialization. No business/demo records are inserted.
-- MySQL 8.0+ / 8.4
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Dumping database structure for voucher_db
CREATE DATABASE IF NOT EXISTS `voucher_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `voucher_db`;

-- Dumping structure for table voucher_db.vouchers
CREATE TABLE IF NOT EXISTS `vouchers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `discount_type` enum('PERCENT','FIXED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `discount_value` decimal(10,2) NOT NULL,
  `max_discount_amount` decimal(10,2) DEFAULT NULL,
  `min_order_amount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `route_filter` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `usage_limit` int NOT NULL DEFAULT '100',
  `used_count` int NOT NULL DEFAULT '0',
  `start_date` datetime NOT NULL,
  `end_date` datetime NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  `per_user_limit` int NOT NULL DEFAULT '1' COMMENT 'So lan moi tai khoan duoc su dung; 0 = khong gioi han',
  `allow_stack` tinyint(1) NOT NULL DEFAULT '0' COMMENT 'Cho phep ket hop voi voucher khac',
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table voucher_db.voucher_usages
CREATE TABLE IF NOT EXISTS `voucher_usages` (
  `id` int NOT NULL AUTO_INCREMENT,
  `voucher_id` int NOT NULL,
  `user_id` int DEFAULT NULL,
  `booking_code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `discount_amount` decimal(10,2) NOT NULL,
  `used_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_voucher_booking` (`voucher_id`,`booking_code`),
  UNIQUE KEY `uk_booking_single_voucher` (`booking_code`),
  CONSTRAINT `fk_usage_voucher` FOREIGN KEY (`voucher_id`) REFERENCES `vouchers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dumping data for table voucher_db.voucher_usages: ~0 rows (approximately)

SET FOREIGN_KEY_CHECKS = 1;


-- GreenC schema initialization (empty operational databases)
-- Schema-only initialization. No business/demo records are inserted.
-- MySQL 8.0+ / 8.4
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Dumping database structure for dispatch_db
CREATE DATABASE IF NOT EXISTS `dispatch_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `dispatch_db`;

-- Dumping structure for table dispatch_db.driver_assignments
CREATE TABLE IF NOT EXISTS `driver_assignments` (
  `id` int NOT NULL AUTO_INCREMENT,
  `trip_id` int NOT NULL,
  `driver_id` int NOT NULL,
  `driver_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `bus_plate` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `route_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `shift_date` date NOT NULL,
  `departure_time` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` enum('ASSIGNED','IN_PROGRESS','COMPLETED','DELAYED','CANCELLED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ASSIGNED',
  `notes` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `assigned_by` int DEFAULT NULL,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table dispatch_db.journey_logs
CREATE TABLE IF NOT EXISTS `journey_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `assignment_id` int NOT NULL,
  `checkpoint_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `event_type` enum('DEPARTED','REST_STOP','INCIDENT','ARRIVED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` text COLLATE utf8mb4_unicode_ci,
  `latitude` decimal(10,7) DEFAULT NULL,
  `longitude` decimal(10,7) DEFAULT NULL,
  `logged_at` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_log_assignment` (`assignment_id`),
  CONSTRAINT `fk_log_assignment` FOREIGN KEY (`assignment_id`) REFERENCES `driver_assignments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 1;


-- GreenC schema initialization (empty operational databases)
-- Schema-only initialization. No business/demo records are inserted.
-- MySQL 8.0+ / 8.4
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Dumping database structure for analytic_db
CREATE DATABASE IF NOT EXISTS `analytic_db` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `analytic_db`;

-- Dumping structure for table analytic_db.daily_revenue_stats
CREATE TABLE IF NOT EXISTS `daily_revenue_stats` (
  `id` int NOT NULL AUTO_INCREMENT,
  `stat_date` date NOT NULL,
  `total_bookings` int NOT NULL DEFAULT '0',
  `total_tickets` int NOT NULL DEFAULT '0',
  `gross_revenue` decimal(14,2) NOT NULL DEFAULT '0.00',
  `refund_amount` decimal(14,2) NOT NULL DEFAULT '0.00',
  `net_revenue` decimal(14,2) NOT NULL DEFAULT '0.00',
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `stat_date` (`stat_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table analytic_db.driver_performance_stats
CREATE TABLE IF NOT EXISTS `driver_performance_stats` (
  `id` int NOT NULL AUTO_INCREMENT,
  `driver_id` int NOT NULL,
  `driver_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `completed_trips` int NOT NULL DEFAULT '0',
  `delayed_trips` int NOT NULL DEFAULT '0',
  `avg_rating` decimal(3,2) NOT NULL DEFAULT '5.00',
  `total_passengers_carried` int NOT NULL DEFAULT '0',
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `driver_id` (`driver_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Dumping structure for table analytic_db.route_performance_stats
CREATE TABLE IF NOT EXISTS `route_performance_stats` (
  `id` int NOT NULL AUTO_INCREMENT,
  `route_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `total_trips` int NOT NULL DEFAULT '0',
  `total_seats_capacity` int NOT NULL DEFAULT '0',
  `seats_sold` int NOT NULL DEFAULT '0',
  `occupancy_rate` decimal(5,2) NOT NULL DEFAULT '0.00',
  `total_revenue` decimal(14,2) NOT NULL DEFAULT '0.00',
  `avg_rating` decimal(3,2) NOT NULL DEFAULT '5.00',
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `route_name` (`route_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 1;


SET FOREIGN_KEY_CHECKS = 1;
