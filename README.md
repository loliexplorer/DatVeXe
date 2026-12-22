# GreenC — Hệ Thống Đặt Xe Trực Tuyến (Microservices & React)

Dự án môn **Phát triển phần mềm hướng dịch vụ (SOSD)** xây dựng theo kiến trúc **8 Microservices** (Database-per-Service trên MySQL 8.x), **1 API Gateway** và **1 Frontend React + Vite + Tailwind CSS**.

---

## 1. Yêu cầu cài đặt môi trường

Trước khi chạy dự án ở máy local, cần cài sẵn:
- **Node.js** `v18+` (khuyên dùng `v20+`)
- **MySQL 8.x** — khuyên dùng **Laragon** (hỗ trợ tự nhận diện tại `C:\laragon`, `D:\laragon` hoặc `E:\laragon`) hoặc **MySQL Server 8.0**
- **Git**

---

## 2. Cách 1: Khởi động nhanh 1-click trên Windows (Khuyên dùng)

### Bước 1: Kéo code mới nhất
```bash
git clone https://github.com/loliexplorer/DatVeXe.git
cd DatVeXe
```
*(Nếu đã có thư mục dự án, chỉ cần chạy: `git pull origin main`)*

### Bước 2: Cấu hình mật khẩu MySQL (chỉ làm nếu `root` có mật khẩu)
- Mặc định của Laragon là **không mật khẩu (`''`)**.
- Nếu MySQL máy bạn có đặt mật khẩu `root`, mở 2 file sau và sửa biến `$DbPassword`:
  - `scripts/start-all.ps1`
  - `scripts/stop-all.ps1`

### Bước 3: Chạy toàn bộ hệ thống
- Nhấp đúp file **`start-all.bat`** tại thư mục gốc dự án (hoặc chạy lệnh):
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\start-all.ps1
  ```
- Script sẽ tự động thực hiện toàn bộ:
  1. Khởi động **MySQL** (nếu chưa chạy).
  2. Kiểm tra và tự tạo **8 database sạch** (chỉ gồm tài khoản Admin `admin@vexere.com` / `Password123@`) từ `database/reset_newGreenC.sql` nếu máy chưa có DB *(không đè dữ liệu cũ nếu DB đã tồn tại)*.
  3. Tự tạo file `.env` từ `.env.example` (kèm đồng bộ `JWT_SECRET` và `INTERNAL_SERVICE_KEY`) nếu thiếu.
  4. Tự chạy `npm install` cho các service/frontend chưa có `node_modules`.
  5. Bật đủ **9 backend services** (`5001–5008`, `8000`) + **Vite frontend** (`5173`), kiểm tra `/health/all` (**8/8 services UP**) và tự mở trình duyệt.
- **Lưu ý auto-migrate:** Nếu máy bạn đã từng cài DB cũ trước đó, khi `git pull origin main` và chạy lại, `user-service`, `trip-service`, `booking-service` sẽ **tự động nâng cấp cột/bảng mới** (`users.deleted_at`, `tickets.seat_active`, `trip_live_locations`) mà không cần reset DB.

### Tắt toàn bộ hệ thống
- Nhấp đúp file **`stop-all.bat`** (hoặc chạy `powershell -ExecutionPolicy Bypass -File scripts\stop-all.ps1`).

---

## 3. Cách 2: Cài đặt & chạy thủ công (macOS / Linux / MySQL độc lập)

### Bước 1: Khởi tạo 8 Database MySQL (chuẩn UTF-8 tiếng Việt)
Mở terminal / cmd và import file tổng hợp `database/init_all.sql`:
```bash
mysql -u root -p --default-character-set=utf8mb4 -e "source /duong/dan/toi/DatVeXe/database/init_all.sql"
```
> **Lưu ý trên Windows PowerShell 5.1:** Không dùng `Get-Content ... | mysql` vì PowerShell 5.1 có thể làm lỗi font tiếng Việt. Hãy dùng `--default-character-set=utf8mb4 -e "source d:/DatVeXe/database/init_all.sql"`.

*(Nếu cần xóa sạch làm lại toàn bộ DB về dữ liệu mẫu ban đầu, có thể chạy thủ công `database/00_RESET_AND_INIT_ALL.sql`.)*

### Bước 2: Tạo file `.env` & cài packages
Trong mỗi thư mục `services/<ten-service>/`, copy `.env.example` thành `.env` rồi cài thư viện:
```bash
# Lặp lại cho từng service (user, trip, booking, payment, notification, voucher, dispatch, analytic, api-gateway)
cd services/user-service
cp .env.example .env
npm install
npm start
```
> Đảm bảo `JWT_SECRET` và `INTERNAL_SERVICE_KEY` trong các file `.env` giống nhau đúng theo `.env.example`.

### Bước 3: Chạy Frontend (`client-web`)
```bash
cd client-web
npm install
npm run dev
```

---

## 4. Cách 3: Chạy bằng Docker & Đưa lên online (HTTPS) miễn phí với Cloudflare Tunnel

Hệ thống đã được đóng gói sẵn **11 container** (`mysql:8.0`, 8 microservices, `api-gateway`, `client-web` kèm Nginx reverse proxy) trong `docker-compose.yml`. Lần chạy đầu sẽ tự tạo 8 database sạch từ `database/reset_newGreenC.sql` (chỉ gồm tài khoản Admin `admin@vexere.com` / `Password123@`).

### Bước 1: Bật toàn bộ hệ thống bằng Docker Desktop
```bash
docker compose up -d --build
```
- **Web Khách hàng & Admin:** http://localhost:5173
- **Cổng Tài xế:** http://localhost:5173/driver.html
- **Swagger Hub (đủ 8 service):** http://localhost:5173/api-docs/ *(hoặc http://localhost:8000/api-docs/)*
- **Health Check:** http://localhost:8000/health/all → `8/8 services UP`
- **Tắt hệ thống:** `docker compose down` *(thêm `-v` nếu muốn reset sạch DB về lại chỉ còn Admin)*

### Bước 2: Đưa lên link HTTPS online miễn phí để demo / test điện thoại (Cloudflare Tunnel)
Nhờ Nginx proxy sẵn `/api/`, `/api-docs/` và `/health` về `api-gateway` trên cổng `5173`, bạn chỉ cần mở **1 tunnel duy nhất** — tự có **HTTPS** (GPS tài xế chạy ngay trên điện thoại), không lỗi CORS, không cần thuê VPS hay tạo tài khoản:

1. **Cài `cloudflared` (chỉ 1 lần):**
   - Windows: `winget install --id Cloudflare.cloudflared` *(mở lại Terminal sau khi cài)*
   - macOS: `brew install cloudflared`
2. **Mở đường hầm HTTPS:**
   ```bash
   cloudflared tunnel --url http://localhost:5173
   ```
3. **Chia sẻ link `https://<ten-ngau-nhien>.trycloudflare.com` vừa hiện ra:**
   - Khách hàng & Admin: `<URL>/`
   - Cổng Tài xế (test GPS thật): `<URL>/driver.html`
   - Swagger Hub (8 service): `<URL>/api-docs/`
4. **Dừng chia sẻ:** Nhấn `Ctrl + C` ở cửa sổ chạy `cloudflared`.

> **Lưu ý:** Link Cloudflare Tunnel chỉ sống khi máy tính đang bật và mỗi lần mở lại sẽ đổi link mới. Chi tiết đầy đủ về cấu hình Docker, đổi cổng/mật khẩu `.env`, SMTP và VietQR xem tại `DOCKER_GUIDE.md` (local).

---

## 5. Kiến trúc cổng (Ports), Database & Swagger UI

| Thành phần | Cổng | Database | Tài liệu API (Swagger) |
|---|---|---|---|
| **client-web (React + Vite)** | `5173` | — | http://localhost:5173 |
| **api-gateway** | `8000` | — | http://localhost:8000/api-docs/ *(Hub gộp 8 service)* · http://localhost:8000/health/all |
| **user-service** | `5001` | `user_db` | http://localhost:5001/api-docs |
| **trip-service** | `5002` | `trip_db` | http://localhost:5002/api-docs |
| **booking-service** | `5003` | `booking_db` | http://localhost:5003/api-docs |
| **payment-service** | `5004` | `payment_db` | http://localhost:5004/api-docs |
| **notification-service** | `5005` | `notification_db` | http://localhost:5005/api-docs |
| **voucher-service** | `5006` | `voucher_db` | http://localhost:5006/api-docs |
| **dispatch-service** | `5007` | `dispatch_db` | http://localhost:5007/api-docs |
| **analytic-service** | `5008` | `analytic_db` | http://localhost:5008/api-docs |

---

## 6. Đường dẫn & Tài khoản test 3 vai trò

- **Trang Khách hàng & Quản trị:** http://localhost:5173
- **Cổng Tài xế (Dashboard riêng):** http://localhost:5173/driver.html

> **Cài mới (qua `start-all.bat` hoặc Docker) chỉ có sẵn tài khoản Admin.** Đăng nhập Admin rồi tạo lần lượt: điểm đi/đến → tuyến → xe → tài xế → lịch chạy. Tài khoản khách hàng thì tự đăng ký trên trang web.
>
> Các tài khoản và voucher có ghi *(dữ liệu mẫu)* bên dưới chỉ tồn tại nếu bạn tự chạy `database/00_RESET_AND_INIT_ALL.sql` trong MySQL. **Cảnh báo: file này xóa toàn bộ 8 database hiện có** rồi tạo lại với dữ liệu mẫu.

Tất cả tài khoản dùng chung mật khẩu: **`Password123@`**

| Vai trò | Email đăng nhập | Ghi chú |
|---|---|---|
| **Khách hàng** *(dữ liệu mẫu)* | `khachhang@gmail.com` | Tìm chuyến, giữ chỗ, thanh toán VietQR/MB Bank, xem vé QR, theo dõi bản đồ GPS trực tiếp |
| **Tài xế 1 / 2** *(dữ liệu mẫu)* | `driver1@vexere.com` / `driver2@vexere.com` | Mở **Cổng tài xế** (`/driver.html`), soát vé QR, báo trạm/sự cố, phát GPS cho khách |
| **Quản trị viên (Admin)** | `admin@vexere.com` | Tự mở **Admin Console** (đủ 8/8 service + tab *Điều phối tài xế*), có nút chuyển qua lại giao diện Khách hàng |

**Mã giảm giá (Voucher) để test đặt vé *(dữ liệu mẫu)*:** `CHAOBANMOI`, `VEXETET50`, `SAPA2026`.

---

## 7. Quy tắc Git & Xử lý lỗi thường gặp

- **Quy tắc Git:** Tuyệt đối **không commit** file `.env` (chứa thông tin nhạy cảm cục bộ) và `node_modules/`. Nếu cần cấu hình tài khoản ngân hàng VietQR thật để test, chỉ sửa trong `services/payment-service/.env`.
- **Kiểm tra hệ thống sống hay chưa:** Mở http://localhost:8000/health/all — kết quả phải là **`8/8 services UP`**.
- **Xem log khi có service không lên:** Toàn bộ log khi chạy `start-all.bat` nằm trong thư mục `logs/` (ví dụ `logs/user-service.err.log`, `logs/booking-service.err.log`).
- **Lỗi xung đột cổng hoặc service cũ bị kẹt:** Chạy `stop-all.bat` rồi chạy lại `start-all.bat`.
- **Lỗi định vị GPS khi test:** Trình duyệt cho phép GPS trên `http://localhost:5173`. Khi deploy chạy online qua mạng cho máy/điện thoại khác, cần chạy qua **HTTPS** để trình duyệt cấp quyền Geolocation.
