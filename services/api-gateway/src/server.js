const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const swaggerUi = require("swagger-ui-express");
const { createProxyMiddleware } = require("http-proxy-middleware");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 8000;

// Khi chạy sau Nginx / Cloudflare Tunnel, mọi request đều đến từ IP của proxy.
// Tin X-Forwarded-For từ mạng nội bộ để rate limiter tính theo IP thật của từng khách.
app.set("trust proxy", "loopback, linklocal, uniquelocal");

// 1. Bảo mật & Middleware cơ bản
// Không dùng express.json() toàn cục để tránh ảnh hưởng body stream khi proxy
app.use(helmet({ contentSecurityPolicy: false }));

app.use(
  cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : "*",
    credentials: true,
  }),
);

app.use(morgan("dev"));

// 2. Rate Limiter chống spam request
const limiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Quá nhiều yêu cầu từ IP của bạn, vui lòng thử lại sau 1 phút!",
  },
});

app.use("/api", limiter);

// 3. Bảng cấu hình định tuyến 8 Microservices
const SERVICE_ROUTES = [
  {
    name: "user-service",
    target: process.env.USER_SERVICE_URL || "http://localhost:5001",
    paths: ["/api/auth", "/api/users"],
    description: "Xác thực JWT, Profile, Điểm hội viên & Quản lý tài xế",
  },
  {
    name: "trip-service",
    target: process.env.TRIP_SERVICE_URL || "http://localhost:5002",
    paths: ["/api/stations", "/api/routes", "/api/trips"],
    description:
      "Bến xe, Tìm chuyến, Sơ đồ ghế 2 tầng, GPS Realtime & Đánh giá",
  },
  {
    name: "booking-service",
    target: process.env.BOOKING_SERVICE_URL || "http://localhost:5003",
    paths: ["/api/bookings", "/api/tickets"],
    description: "Giữ chỗ 10 phút, Đặt vé QR, Tài xế Check-in & Hủy vé",
  },
  {
    name: "payment-service",
    target: process.env.PAYMENT_SERVICE_URL || "http://localhost:5004",
    paths: ["/api/payments"],
    description: "VietQR Napas247, Cổng VNPay/MoMo, Webhook IPN & Hoàn tiền",
  },
  {
    name: "notification-service",
    target: process.env.NOTIFICATION_SERVICE_URL || "http://localhost:5005",
    paths: ["/api/notifications"],
    description: "Gửi Email HTML vé điện tử kèm QR, hoàn tiền & nhắc lịch",
  },
  {
    name: "voucher-service",
    target: process.env.VOUCHER_SERVICE_URL || "http://localhost:5006",
    paths: ["/api/vouchers"],
    description: "Mã giảm giá, Kiểm tra điều kiện áp mã & Đổi điểm hội viên",
  },
  {
    name: "dispatch-service",
    target: process.env.DISPATCH_SERVICE_URL || "http://localhost:5007",
    paths: ["/api/dispatch"],
    description: "Phân công ca chạy tài xế, Nhật ký hành trình & Báo cáo sự cố",
  },
  {
    name: "analytic-service",
    target: process.env.ANALYTIC_SERVICE_URL || "http://localhost:5008",
    paths: ["/api/analytics"],
    description: "Thống kê doanh thu, Tỷ lệ lấp đầy ghế & Hiệu suất tài xế",
  },
];

// 4. Proxy riêng cho các API Admin của Trip Service
// Frontend gọi /api/trips/admin/...
// Gateway chuyển tiếp thành /api/admin/... đến Trip Service
app.use(
  createProxyMiddleware({
    target: process.env.TRIP_SERVICE_URL || "http://localhost:5002",
    changeOrigin: true,
    pathFilter: ["/api/trips/admin"],
    pathRewrite: {
      "^/api/trips/admin": "/api/admin",
    },
    on: {
      error: (err, req, res) => {
        console.error("[api-gateway] Admin Trip Proxy Error:", err.message);

        if (!res.headersSent) {
          res.status(502).json({
            success: false,
            message: "Trip Service không phản hồi",
          });
        }
      },
    },
  }),
);

// Proxy riêng cho API quản lý đánh giá của Admin
app.use(
  createProxyMiddleware({
    target: process.env.TRIP_SERVICE_URL || "http://localhost:5002",
    changeOrigin: true,
    pathFilter: ["/api/admin/reviews"],
    on: {
      error: (err, req, res) => {
        console.error("[api-gateway] Admin Reviews Proxy Error:", err.message);

        if (!res.headersSent) {
          res.status(502).json({
            success: false,
            message: "Trip Service không phản hồi",
          });
        }
      },
    },
  }),
);

// 5. Đăng ký Reverse Proxy cho từng Microservice
for (const service of SERVICE_ROUTES) {
  app.use(
    createProxyMiddleware({
      target: service.target,
      changeOrigin: true,
      pathFilter: service.paths,
      on: {
        error: (err, req, res) => {
          console.error(
            `[api-gateway] Proxy error -> ${service.name} (${service.target}):`,
            err.message,
          );

          if (!res.headersSent) {
            res.status(502).json({
              success: false,
              service: service.name,
              message: `Dịch vụ ${service.name} hiện không phản hồi. Vui lòng kiểm tra lại!`,
            });
          }
        },
      },
    }),
  );
}

// 6. Trang chủ & Unified Swagger Hub (1 link cho cả 8 Microservices)
app.get("/api-docs/specs/:serviceName", async (req, res) => {
  const service = SERVICE_ROUTES.find(
    (s) => s.name === req.params.serviceName,
  );
  if (!service) {
    return res.status(404).json({
      success: false,
      message: `Không tìm thấy service '${req.params.serviceName}'`,
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(`${service.target}/api-docs.json`, {
      signal: controller.signal,
    });
    if (!resp.ok) {
      return res.status(502).json({
        success: false,
        service: service.name,
        message: `Không tải được Swagger spec từ ${service.name} (HTTP ${resp.status})`,
      });
    }

    const spec = await resp.json();
    spec.servers = [
      { url: "/", description: "GreenC API Gateway (Origin hiện tại)" },
    ];

    if (
      service.name === "trip-service" &&
      spec.paths &&
      typeof spec.paths === "object"
    ) {
      const rewrittenPaths = {};
      for (const [routePath, pathItem] of Object.entries(spec.paths)) {
        const newPath = /^\/api\/admin\/(?!reviews(?:\/|$))/.test(routePath)
          ? routePath.replace(/^\/api\/admin\//, "/api/trips/admin/")
          : routePath;
        rewrittenPaths[newPath] = pathItem;
      }
      spec.paths = rewrittenPaths;
    }

    return res.json(spec);
  } catch (err) {
    return res.status(502).json({
      success: false,
      service: service.name,
      message: `Dịch vụ ${service.name} hiện không phản hồi khi lấy Swagger spec: ${err.message}`,
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(null, {
    explorer: true,
    customSiteTitle: "GreenC Microservices — Swagger Hub",
    swaggerOptions: {
      urls: SERVICE_ROUTES.map((service) => ({
        url: `/api-docs/specs/${service.name}`,
        name: `${service.name} — ${service.description}`,
      })),
    },
  }),
);

app.get("/", (req, res) => {
  const baseUrl = `${req.protocol}://${req.get("host")}`;
  res.json({
    success: true,
    gateway: "GreenC API Gateway",
    port: PORT,
    swagger_hub: `${baseUrl}/api-docs`,
    health_check_all: `${baseUrl}/health/all`,
    services: SERVICE_ROUTES.map((service) => ({
      name: service.name,
      routes: service.paths,
      target: service.target,
      swagger_spec: `${baseUrl}/api-docs/specs/${service.name}`,
      swagger_direct: `${service.target}/api-docs`,
      description: service.description,
    })),
  });
});

// 7. Health Check Gateway
app.get("/health", (req, res) => {
  res.json({
    status: "UP",
    service: "api-gateway",
    timestamp: new Date().toISOString(),
  });
});

// 8. Health Check tổng hợp cả 8 Microservices
app.get("/health/all", async (req, res) => {
  const results = await Promise.all(
    SERVICE_ROUTES.map(async (service) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);

      try {
        const resp = await fetch(`${service.target}/health`, {
          signal: controller.signal,
        });

        clearTimeout(timeout);

        if (resp.ok) {
          const data = await resp.json();

          return {
            name: service.name,
            url: service.target,
            status: "UP",
            details: data,
          };
        }

        return {
          name: service.name,
          url: service.target,
          status: "DOWN",
          http_status: resp.status,
        };
      } catch (err) {
        clearTimeout(timeout);

        return {
          name: service.name,
          url: service.target,
          status: "DOWN",
          error: err.message,
        };
      }
    }),
  );

  const upCount = results.filter((result) => result.status === "UP").length;

  res.status(upCount === results.length ? 200 : 207).json({
    gateway: "UP",
    summary: `${upCount}/${results.length} services UP`,
    timestamp: new Date().toISOString(),
    services: results,
  });
});

// 9. 404 handler cho các route không khớp
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `API Gateway không tìm thấy đường dẫn định tuyến cho: ${req.originalUrl}`,
  });
});

// 10. Khởi động API Gateway
app.listen(PORT, () => {
  console.log(`[api-gateway] is running on http://localhost:${PORT}`);

  console.log(
    `[api-gateway] Swagger Hub (8 Services): http://localhost:${PORT}/api-docs`,
  );
  console.log(
    `[api-gateway] Health Check All 8 Services: http://localhost:${PORT}/health/all`,
  );
});
