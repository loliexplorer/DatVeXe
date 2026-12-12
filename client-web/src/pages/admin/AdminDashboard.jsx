import React, { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  Users,
  Bus,
  MapPinned,
  Ticket,
  CreditCard,
  LogOut,
  Search,
  Bell,
  TrendingUp,
  Wallet,
  CalendarDays,
  CalendarClock,
  CircleCheck,
  Menu,
  ArrowUpRight,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";
import StatusBadge from "../../components/admin/StatusBadge";
import AdminSchedulePanel from "../../components/admin/AdminSchedulePanel";
import AdminOperationsPanel from "../../components/admin/AdminOperationsPanel";

const initialBuses = [
  {
    id: 1,
    plate: "29B-998.88",
    type: "Giường nằm VIP",
    seats: 20,
    status: "ACTIVE",
  },
  {
    id: 2,
    plate: "51B-123.45",
    type: "Limousine",
    seats: 12,
    status: "ACTIVE",
  },
];

const navItems = [
  { id: "overview", label: "Tổng quan", icon: LayoutDashboard },
  { id: "notifications", label: "Thông báo", icon: Bell },
  { id: "users", label: "Tài khoản", icon: Users },
  { id: "trips", label: "Chuyến xe", icon: Bus },
  { id: "schedules", label: "Lịch chạy", icon: CalendarClock },
  { id: "bookings", label: "Đặt vé", icon: Ticket },
  { id: "payments", label: "Thanh toán", icon: CreditCard },
  { id: "operations", label: "Tuyến, điểm & xe", icon: MapPinned },
  { id: "buses", label: "Quản lý xe", icon: MapPinned },
];

const money = (value) => `${Number(value || 0).toLocaleString("vi-VN")} đ`;

// Khai báo ngoài AdminDashboard: nếu định nghĩa bên trong, mỗi lần render React coi là component mới
// -> unmount/mount lại toàn bộ bảng (mất focus, mất vị trí cuộn, chậm)
const TableWrap = ({ children }) => (
  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="overflow-x-auto">{children}</div>
  </div>
);

const toDateTimeLocalValue = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).replace(" ", "T").slice(0, 16);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

const StatCard = ({ title, value, note }) => (
  <section className="group relative overflow-hidden rounded-2xl border border-[#DAE5C7] bg-[#F8FAFC] p-5 shadow-[0_8px_24px_rgba(39,48,43,0.04)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(39,48,43,0.08)]">
    <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#B1D99A] via-[#B1D99A] to-[#DAE5C7]" />
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-[#71695E]">
          {title}
        </p>
        <p className="mt-3 break-words text-2xl font-bold tracking-tight text-[#054241]">
          {value}
        </p>
        <p className="mt-2 text-xs font-medium text-[#601800]">{note}</p>
      </div>
    </div>
  </section>
);

const roleName = (role) =>
  ({
    ADMIN: "Quản trị viên",
    DRIVER: "Tài xế",
    CUSTOMER: "Khách hàng",
  })[role] || role;

const statusName = (status) =>
  ({
    ACTIVE: "Hoạt động",
    INACTIVE: "Ngừng hoạt động",
    SCHEDULED: "Sắp khởi hành",
    DEPARTED: "Đang chạy",
    COMPLETED: "Hoàn thành",
    CANCELLED: "Đã hủy",
    CONFIRMED: "Đã xác nhận",
    PENDING: "Chờ xử lý",
    SUCCESS: "Thành công",
    FAILED: "Thất bại",
    REFUNDED: "Đã hoàn tiền",
    MAINTENANCE: "Bảo trì",
  })[status] || status;

const API_GATEWAY =
  import.meta.env.VITE_API_GATEWAY_URL || "http://localhost:8000";

export default function AdminDashboard({
  user,
  token,
  onLogout,
  onSwitchToUserView,
}) {
  const authToken = token || user?.token;

  const [active, setActive] = useState("overview");

  // Tài khoản lấy trực tiếp từ Backend
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState("");
  const [updatingUserId, setUpdatingUserId] = useState(null);
  const [deletingUserId, setDeletingUserId] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [savingUser, setSavingUser] = useState(false);
  const [editUserError, setEditUserError] = useState("");
  const [showCreateDriver, setShowCreateDriver] = useState(false);
  const [creatingDriver, setCreatingDriver] = useState(false);
  const [driverFormError, setDriverFormError] = useState("");
  const [createdDriverCredentials, setCreatedDriverCredentials] =
    useState(null);
  const [driverForm, setDriverForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    license_number: "",
    experience_years: "1",
  });

  // Chuyến xe lấy trực tiếp từ Backend
  const [trips, setTrips] = useState([]);
  const [tripsLoading, setTripsLoading] = useState(true);
  const [tripsError, setTripsError] = useState("");
  const [updatingTripId, setUpdatingTripId] = useState(null);

  // Thanh toán lấy trực tiếp từ Backend
  const [payments, setPayments] = useState([]);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [paymentsError, setPaymentsError] = useState("");

  const [bookings, setBookings] = useState([]);
  const [query, setQuery] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("ALL");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState("");

  // Lịch sử thông báo từ Notification Service
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState("");
  const [expandedNotificationIds, setExpandedNotificationIds] = useState(
    () => new Set(),
  );
  const [notificationRefresh, setNotificationRefresh] = useState(0);

  // Đánh giá khách hàng từ Trip Service
  const [reviews, setReviews] = useState([]);
  const [reviewsStats, setReviewsStats] = useState({ total: 0, average: 0 });
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState("");
  const [reviewRatingFilter, setReviewRatingFilter] = useState("ALL");
  const [reviewRefresh, setReviewRefresh] = useState(0);
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewPagination, setReviewPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    total_pages: 1,
  });

  // Quản lý voucher từ Voucher Service
  const [vouchers, setVouchers] = useState([]);
  const [voucherSummary, setVoucherSummary] = useState({
    total: 0,
    active: 0,
    expired: 0,
    exhausted: 0,
    inactive: 0,
    used: 0,
    discountTotal: 0,
  });
  const [vouchersLoading, setVouchersLoading] = useState(false);
  const [vouchersError, setVouchersError] = useState("");
  const [voucherRefresh, setVoucherRefresh] = useState(0);
  const [voucherStatusFilter, setVoucherStatusFilter] = useState("ALL");
  const [showCreateVoucher, setShowCreateVoucher] = useState(false);
  const [editingVoucherId, setEditingVoucherId] = useState(null);
  const [creatingVoucher, setCreatingVoucher] = useState(false);
  const [voucherFormError, setVoucherFormError] = useState("");
  const [voucherForm, setVoucherForm] = useState({
    code: "",
    title: "",
    description: "",
    discount_type: "PERCENT",
    discount_value: "10",
    max_discount_amount: "",
    min_order_amount: "0",
    route_filter: "",
    usage_limit: "100",
    per_user_limit: "1",
    start_date: "",
    end_date: "",
  });
  const [deactivatingVoucherId, setDeactivatingVoucherId] = useState(null);
  // Tìm kiếm tuyến áp dụng trong danh sách tuyến thực tế lấy từ Trip Service
  const [voucherRouteSearch, setVoucherRouteSearch] = useState("");
  const [showVoucherRouteOptions, setShowVoucherRouteOptions] = useState(false);

  // Quản lý xe lấy trực tiếp từ Backend
  const [buses, setBuses] = useState([]);
  const [busesLoading, setBusesLoading] = useState(true);
  const [busesError, setBusesError] = useState("");
  const [updatingBusId, setUpdatingBusId] = useState(null);

  // Dữ liệu Dashboard từ Backend
  const [dashboardData, setDashboardData] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState("");
  const [dashboardPeriod, setDashboardPeriod] = useState("month");

  // Báo cáo & thống kê từ Analytic Service
  const [analyticsOverview, setAnalyticsOverview] = useState(null);
  const [analyticsRevenue, setAnalyticsRevenue] = useState([]);
  const [analyticsRoutes, setAnalyticsRoutes] = useState([]);
  const [analyticsDrivers, setAnalyticsDrivers] = useState([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");
  const [analyticsRange, setAnalyticsRange] = useState("7");
  const [analyticsFrom, setAnalyticsFrom] = useState("");
  const [analyticsTo, setAnalyticsTo] = useState("");

  // 5 đơn đặt vé gần đây
  const [recentBookings, setRecentBookings] = useState([]);
  const [recentBookingsLoading, setRecentBookingsLoading] = useState(true);
  const [recentBookingsError, setRecentBookingsError] = useState("");

  // Tất cả đơn đặt vé
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingsError, setBookingsError] = useState("");

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  const overview = dashboardData?.overview;

  // Biểu đồ Dashboard
  const chartData = useMemo(() => {
    const revenue = dashboardData?.charts?.revenue || [];
    const bookingChart = dashboardData?.charts?.bookings || [];

    const months = [];
    const now = new Date();

    for (let i = 5; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);

      const monthKey = `${date.getFullYear()}-${String(
        date.getMonth() + 1,
      ).padStart(2, "0")}`;

      months.push({
        month: monthKey,
        label: `T${date.getMonth() + 1}`,
        revenue: 0,
        totalBookings: 0,
      });
    }

    const revenueMap = new Map(
      revenue.map((item) => [item.month, Number(item.revenue) || 0]),
    );

    const bookingMap = new Map(
      bookingChart.map((item) => [item.month, Number(item.totalBookings) || 0]),
    );

    const monthlyData = months.map((item) => ({
      ...item,
      revenue: revenueMap.get(item.month) || 0,
      totalBookings: bookingMap.get(item.month) || 0,
    }));

    return { monthlyData };
  }, [dashboardData]);

  // Lấy danh sách tài khoản từ Backend
  useEffect(() => {
    const controller = new AbortController();

    const fetchUsers = async () => {
      if (!authToken) {
        setUsersError("Không tìm thấy token. Vui lòng đăng nhập lại.");
        setUsersLoading(false);
        return;
      }

      try {
        setUsersLoading(true);
        setUsersError("");

        const response = await fetch(
          `${API_GATEWAY}/api/users/admin/users`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${authToken}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          },
        );

        const data = await response.json();

        if (!response.ok || data.status !== "success") {
          throw new Error(data.message || "Không thể tải danh sách tài khoản.");
        }

        setUsers(
          (Array.isArray(data.users) ? data.users : []).map((item) => ({
            ...item,
            id: Number(item.id),
            active: Number(item.active) === 1 || item.active === true,
            membership_tier: item.membership_tier || "BRONZE",
            loyalty_points: Number(item.loyalty_points || 0),
          })),
        );
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Users API error:", error);
          setUsersError(error.message || "Không thể kết nối đến máy chủ.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setUsersLoading(false);
        }
      }
    };

    fetchUsers();

    return () => controller.abort();
  }, [authToken]);

  // Lấy danh sách chuyến xe từ Backend
  useEffect(() => {
    const controller = new AbortController();

    const fetchTrips = async () => {
      if (!authToken) {
        setTripsError("Không tìm thấy token. Vui lòng đăng nhập lại.");
        setTripsLoading(false);
        return;
      }

      try {
        setTripsLoading(true);
        setTripsError("");

        const response = await fetch(
          `${API_GATEWAY}/api/trips/admin/trips`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${authToken}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          },
        );

        const data = await response.json();

        if (!response.ok || data.status !== "success") {
          throw new Error(data.message || "Không thể tải danh sách chuyến xe.");
        }

        const normalizedTrips = (
          Array.isArray(data.trips) ? data.trips : []
        ).map((item) => {
          const departureDate = item.departure
            ? new Date(item.departure)
            : null;

          const formattedDeparture =
            departureDate && !Number.isNaN(departureDate.getTime())
              ? departureDate.toLocaleString("vi-VN")
              : "—";

          return {
            ...item,
            id: Number(item.id),
            route: item.route || "Chưa có thông tin tuyến",
            bus: item.bus || "—",
            busPlate: item.bus || "",
            driver: item.driver || "Chưa phân công",
            departureRaw: item.departure || "",
            departure: formattedDeparture,
            departureRaw: item.departure || null,
            price: Number(item.price || 0),
            status: item.status,
          };
        });

        setTrips(normalizedTrips);
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Trips API error:", error);
          setTripsError(error.message || "Không thể kết nối đến máy chủ.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setTripsLoading(false);
        }
      }
    };

    fetchTrips();

    return () => controller.abort();
  }, [authToken]);

  // Lấy danh sách thanh toán từ Backend
  useEffect(() => {
    const controller = new AbortController();

    const fetchPayments = async () => {
      if (!authToken) {
        setPaymentsError("Không tìm thấy token. Vui lòng đăng nhập lại.");
        setPaymentsLoading(false);
        return;
      }

      try {
        setPaymentsLoading(true);
        setPaymentsError("");

        const response = await fetch(
          `${API_GATEWAY}/api/payments/admin/payments`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${authToken}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          },
        );

        const data = await response.json();

        if (!response.ok || data.status !== "success") {
          throw new Error(
            data.message || "Không thể tải danh sách thanh toán.",
          );
        }

        const normalizedPayments = (
          Array.isArray(data.payments) ? data.payments : []
        ).map((item) => {
          const paidDate = item.paid_at ? new Date(item.paid_at) : null;

          const formattedDate =
            paidDate && !Number.isNaN(paidDate.getTime())
              ? paidDate.toLocaleString("vi-VN")
              : "Chưa thanh toán";

          return {
            id: Number(item.id),
            code: item.transaction_id || `PAY-${item.id}`,
            booking: item.booking_code || "—",
            customer: item.customer_name || "Không rõ",
            phone: item.customer_phone || "—",
            route: item.route || "—",
            method: item.payment_method || "—",
            amount: Number(item.amount || 0),
            status: item.status,
            date: formattedDate,
          };
        });

        setPayments(normalizedPayments);
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Payments API error:", error);
          setPaymentsError(error.message || "Không thể kết nối đến máy chủ.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setPaymentsLoading(false);
        }
      }
    };

    fetchPayments();

    return () => controller.abort();
  }, [authToken]);

  // Lấy danh sách xe từ Backend
  useEffect(() => {
    const controller = new AbortController();

    const fetchBuses = async () => {
      if (!authToken) {
        setBusesError("Không tìm thấy token. Vui lòng đăng nhập lại.");
        setBusesLoading(false);
        return;
      }

      try {
        setBusesLoading(true);
        setBusesError("");

        const response = await fetch(
          `${API_GATEWAY}/api/trips/admin/buses`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${authToken}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          },
        );

        const data = await response.json();

        if (!response.ok || data.status !== "success") {
          throw new Error(data.message || "Không thể tải danh sách xe.");
        }

        const normalizedBuses = (
          Array.isArray(data.buses) ? data.buses : []
        ).map((item) => ({
          id: Number(item.id),
          plate: item.plate_number || "—",
          type: item.bus_type || "—",
          floorCount: Number(item.floor_count || 0),
          seats: Number(item.total_seats || 0),
          totalTrips: Number(item.total_trips || 0),
          status: item.status,
        }));

        setBuses(normalizedBuses);
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Buses API error:", error);
          setBusesError(error.message || "Không thể kết nối đến máy chủ.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setBusesLoading(false);
        }
      }
    };

    fetchBuses();

    return () => controller.abort();
  }, [authToken]);

  // Lấy số liệu tổng quan
  useEffect(() => {
    const controller = new AbortController();

    const fetchDashboard = async () => {
      if (!authToken) {
        setDashboardError(
          "Không tìm thấy token đăng nhập. Vui lòng đăng nhập lại.",
        );
        setDashboardLoading(false);
        return;
      }

      try {
        setDashboardLoading(true);
        setDashboardError("");

        const response = await fetch(
          `${API_GATEWAY}/api/analytics/admin/dashboard?period=${dashboardPeriod}`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${authToken}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          },
        );

        const data = await response.json();

        if (!response.ok || data.status !== "success") {
          throw new Error(data.message || "Không thể tải dữ liệu Dashboard.");
        }

        setDashboardData(data);
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Dashboard API error:", error);
          setDashboardError(error.message || "Không thể kết nối đến máy chủ.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setDashboardLoading(false);
        }
      }
    };

    fetchDashboard();

    return () => controller.abort();
  }, [authToken, dashboardPeriod]);

  // Lấy 5 đơn đặt vé gần đây
  useEffect(() => {
    const controller = new AbortController();

    const fetchRecentBookings = async () => {
      if (!authToken) {
        setRecentBookingsError(
          "Không tìm thấy token đăng nhập. Vui lòng đăng nhập lại.",
        );
        setRecentBookingsLoading(false);
        return;
      }

      try {
        setRecentBookingsLoading(true);
        setRecentBookingsError("");

        const response = await fetch(
          `${API_GATEWAY}/api/bookings/admin/bookings/recent`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${authToken}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          },
        );

        const data = await response.json();

        if (!response.ok || data.status !== "success") {
          throw new Error(
            data.message || "Không thể tải danh sách đơn đặt vé gần đây.",
          );
        }

        setRecentBookings(Array.isArray(data.bookings) ? data.bookings : []);
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Recent bookings API error:", error);
          setRecentBookingsError(
            error.message || "Không thể kết nối đến máy chủ.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setRecentBookingsLoading(false);
        }
      }
    };

    fetchRecentBookings();

    return () => controller.abort();
  }, [authToken]);

  // Lấy tất cả đơn đặt vé
  useEffect(() => {
    const controller = new AbortController();

    const fetchAllBookings = async () => {
      if (!authToken) {
        setBookingsError(
          "Không tìm thấy token đăng nhập. Vui lòng đăng nhập lại.",
        );
        setBookingsLoading(false);
        return;
      }

      try {
        setBookingsLoading(true);
        setBookingsError("");

        const response = await fetch(
          `${API_GATEWAY}/api/bookings/admin/bookings`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${authToken}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          },
        );

        const data = await response.json();

        if (!response.ok || data.status !== "success") {
          throw new Error(
            data.message || "Không thể tải danh sách đơn đặt vé.",
          );
        }

        const apiBookings = Array.isArray(data.bookings) ? data.bookings : [];

        const normalizedBookings = apiBookings.map((b) => {
          const origin = b.origin || "";
          const destination = b.destination || "";

          const trip =
            b.trip ||
            (origin && destination
              ? `${origin} → ${destination}`
              : "Chưa có thông tin tuyến");

          const createdDate = b.createdAt || b.created_at;

          let formattedDate = "—";

          if (createdDate) {
            const parsedDate = new Date(createdDate);

            formattedDate = !Number.isNaN(parsedDate.getTime())
              ? parsedDate.toLocaleDateString("vi-VN")
              : String(createdDate);
          }

          return {
            id: b.id,
            code: b.bookingCode || "",
            customer: b.customerName || "",
            phone: b.customerPhone || "",
            trip,
            seats:
              b.seats ||
              (b.totalSeats ? `${b.totalSeats} ghế` : "Chưa có thông tin"),
            amount: Number(b.totalAmount || 0),
            status: b.status,
            date: formattedDate,
          };
        });

        setBookings(normalizedBookings);
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("All bookings API error:", error);
          setBookingsError(error.message || "Không thể kết nối đến máy chủ.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setBookingsLoading(false);
        }
      }
    };

    fetchAllBookings();

    return () => controller.abort();
  }, [authToken]);

  // Chỉ tải báo cáo khi Admin mở trang Báo cáo & thống kê
  useEffect(() => {
    if (active !== "analytics") return;

    const controller = new AbortController();
    const fetchAnalytics = async () => {
      if (!authToken) {
        setAnalyticsError(
          "Không tìm thấy token đăng nhập. Vui lòng đăng nhập lại.",
        );
        return;
      }

      try {
        setAnalyticsLoading(true);
        setAnalyticsError("");
        const revenueParams = new URLSearchParams();
        if (analyticsRange === "custom") {
          if (!analyticsFrom || !analyticsTo) {
            setAnalyticsRevenue([]);
            setAnalyticsLoading(false);
            return;
          }
          if (analyticsFrom > analyticsTo) {
            throw new Error("Ngày bắt đầu không được sau ngày kết thúc.");
          }
          revenueParams.set("from", analyticsFrom);
          revenueParams.set("to", analyticsTo);
        } else {
          revenueParams.set("days", analyticsRange);
        }

        const headers = {
          Authorization: `Bearer ${authToken}`,
          "Content-Type": "application/json",
        };
        const [overviewRes, revenueRes, routesRes, driversRes] =
          await Promise.all([
            fetch(`${API_GATEWAY}/api/analytics/overview`, {
              headers,
              signal: controller.signal,
            }),
            fetch(
              `${API_GATEWAY}/api/analytics/revenue?${revenueParams.toString()}`,
              { headers, signal: controller.signal },
            ),
            fetch(`${API_GATEWAY}/api/analytics/top-routes`, {
              headers,
              signal: controller.signal,
            }),
            fetch(`${API_GATEWAY}/api/analytics/driver-performance`, {
              headers,
              signal: controller.signal,
            }),
          ]);
        const [overviewResult, revenueResult, routesResult, driversResult] =
          await Promise.all([
            overviewRes.json(),
            revenueRes.json(),
            routesRes.json(),
            driversRes.json(),
          ]);
        if (!overviewRes.ok || overviewResult.success !== true)
          throw new Error(
            overviewResult.message || "Không thể tải tổng quan thống kê.",
          );
        if (!revenueRes.ok || revenueResult.success !== true)
          throw new Error(
            revenueResult.message || "Không thể tải biểu đồ doanh thu.",
          );
        if (!routesRes.ok || routesResult.success !== true)
          throw new Error(
            routesResult.message || "Không thể tải hiệu suất tuyến.",
          );
        if (!driversRes.ok || driversResult.success !== true)
          throw new Error(
            driversResult.message || "Không thể tải hiệu suất tài xế.",
          );

        setAnalyticsOverview(overviewResult.data || null);
        setAnalyticsRevenue(
          Array.isArray(revenueResult.data) ? revenueResult.data : [],
        );
        setAnalyticsRoutes(
          Array.isArray(routesResult.data) ? routesResult.data : [],
        );
        setAnalyticsDrivers(
          Array.isArray(driversResult.data) ? driversResult.data : [],
        );
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Analytics API error:", error);
          setAnalyticsError(error.message || "Không thể kết nối đến máy chủ.");
        }
      } finally {
        if (!controller.signal.aborted) setAnalyticsLoading(false);
      }
    };

    fetchAnalytics();
    return () => controller.abort();
  }, [active, authToken, analyticsRange, analyticsFrom, analyticsTo]);

  // Chỉ tải lịch sử thông báo khi Admin mở trang Thông báo
  useEffect(() => {
    if (active !== "notifications") return;

    const controller = new AbortController();
    const fetchNotifications = async () => {
      if (!authToken) {
        setNotificationsError("Không tìm thấy token. Vui lòng đăng nhập lại.");
        return;
      }

      try {
        setNotificationsLoading(true);
        setNotificationsError("");
        const response = await fetch(
          `${API_GATEWAY}/api/notifications/history`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${authToken}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          },
        );
        const result = await response.json();
        if (!response.ok || result.success !== true) {
          throw new Error(result.message || "Không thể tải lịch sử thông báo.");
        }
        setNotifications(Array.isArray(result.data) ? result.data : []);
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Notification history API error:", error);
          setNotificationsError(
            error.message || "Không thể kết nối đến máy chủ.",
          );
        }
      } finally {
        if (!controller.signal.aborted) setNotificationsLoading(false);
      }
    };

    fetchNotifications();
    return () => controller.abort();
  }, [active, authToken, notificationRefresh]);

  // Chỉ tải đánh giá khi Admin mở trang Đánh giá khách hàng
  useEffect(() => {
    if (active !== "reviews") return;

    const controller = new AbortController();
    const fetchReviews = async () => {
      if (!authToken) {
        setReviewsError("Không tìm thấy token. Vui lòng đăng nhập lại.");
        return;
      }

      try {
        setReviewsLoading(true);
        setReviewsError("");
        const params = new URLSearchParams({
          page: String(reviewPage),
          limit: "10",
        });
        if (reviewRatingFilter !== "ALL") {
          params.set("rating", reviewRatingFilter);
        }
        const reviewSearch = query.trim().toLowerCase();
        if (reviewSearch) params.set("search", reviewSearch);

        const response = await fetch(
          `${API_GATEWAY}/api/trips/admin/reviews?${params.toString()}`,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${authToken}`,
              "Content-Type": "application/json",
            },
            signal: controller.signal,
          },
        );
        const result = await response.json();
        if (!response.ok || result.success !== true) {
          throw new Error(
            result.message || "Không thể tải đánh giá khách hàng.",
          );
        }
        setReviews(Array.isArray(result.data) ? result.data : []);
        setReviewsStats({
          total: Number(result.summary?.total_reviews || 0),
          average: Number(result.summary?.average_rating || 0),
          distribution: result.summary?.distribution || {},
        });
        setReviewPagination(
          result.pagination || {
            page: reviewPage,
            limit: 10,
            total: 0,
            total_pages: 1,
          },
        );
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Admin reviews API error:", error);
          setReviewsError(error.message || "Không thể kết nối đến máy chủ.");
        }
      } finally {
        if (!controller.signal.aborted) setReviewsLoading(false);
      }
    };

    fetchReviews();
    return () => controller.abort();
  }, [active, authToken, reviewRefresh, reviewPage, reviewRatingFilter, query]);

  // Chỉ tải danh sách voucher đầy đủ khi Admin mở trang này
  useEffect(() => {
    if (active !== "vouchers") return;
    const controller = new AbortController();
    const loadVouchers = async () => {
      if (!authToken) {
        setVouchersError("Không tìm thấy token. Vui lòng đăng nhập lại.");
        return;
      }
      try {
        setVouchersLoading(true);
        setVouchersError("");
        const response = await fetch(
          `${API_GATEWAY}/api/vouchers/admin`,
          {
            headers: { Authorization: `Bearer ${authToken}` },
            signal: controller.signal,
          },
        );
        const result = await response.json();
        if (!response.ok || result.success !== true)
          throw new Error(result.message || "Không thể tải danh sách voucher.");
        setVouchers(Array.isArray(result.data) ? result.data : []);
        setVoucherSummary(
          result.summary || {
            total: 0,
            active: 0,
            expired: 0,
            exhausted: 0,
            inactive: 0,
            used: 0,
            discountTotal: 0,
          },
        );
      } catch (error) {
        if (error.name !== "AbortError") {
          setVouchersError(error.message || "Không thể kết nối đến máy chủ.");
        }
      } finally {
        if (!controller.signal.aborted) setVouchersLoading(false);
      }
    };
    loadVouchers();
    return () => controller.abort();
  }, [active, authToken, voucherRefresh]);

  const saveVoucher = async (event) => {
    event.preventDefault();
    if (!authToken) {
      setVoucherFormError("Không tìm thấy token. Vui lòng đăng nhập lại.");
      return;
    }
    if (
      voucherRouteSearch.trim() &&
      voucherRouteSearch.trim() !== voucherForm.route_filter
    ) {
      setVoucherFormError(
        "Vui lòng chọn một tuyến trong danh sách gợi ý hoặc chọn Tất cả tuyến xe.",
      );
      setShowVoucherRouteOptions(true);
      return;
    }
    try {
      setCreatingVoucher(true);
      setVoucherFormError("");
      const payload = {
        ...voucherForm,
        discount_value: Number(voucherForm.discount_value),
        max_discount_amount:
          voucherForm.max_discount_amount === ""
            ? null
            : Number(voucherForm.max_discount_amount),
        min_order_amount: Number(voucherForm.min_order_amount || 0),
        usage_limit: Number(voucherForm.usage_limit),
        per_user_limit: Number(voucherForm.per_user_limit),
        start_date: voucherForm.start_date.replace("T", " ") + ":00",
        end_date: voucherForm.end_date.replace("T", " ") + ":00",
      };
      const isEditing = editingVoucherId !== null;
      const response = await fetch(
        isEditing
          ? `${API_GATEWAY}/api/vouchers/${editingVoucherId}`
          : `${API_GATEWAY}/api/vouchers`,
        {
          method: isEditing ? "PATCH" : "POST",
          headers: {
            Authorization: `Bearer ${authToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );
      const result = await response.json();
      if (!response.ok || result.success !== true)
        throw new Error(result.message || "Không thể tạo voucher.");
      setShowCreateVoucher(false);
      setEditingVoucherId(null);
      setVoucherForm({
        code: "",
        title: "",
        description: "",
        discount_type: "PERCENT",
        discount_value: "10",
        max_discount_amount: "",
        min_order_amount: "0",
        route_filter: "",
        usage_limit: "100",
        per_user_limit: "1",
        start_date: "",
        end_date: "",
      });
      setVoucherRouteSearch("");
      setShowVoucherRouteOptions(false);
      setNotice(result.message || (isEditing ? "Cập nhật voucher thành công." : "Tạo voucher thành công."));
      setVoucherRefresh((v) => v + 1);
    } catch (error) {
      setVoucherFormError(error.message || "Không thể kết nối đến máy chủ.");
    } finally {
      setCreatingVoucher(false);
    }
  };

  const editVoucher = (voucher) => {
    setEditingVoucherId(voucher.id);
    setVoucherForm({
      code: voucher.code || "",
      title: voucher.title || "",
      description: voucher.description || "",
      discount_type: voucher.discount_type || "PERCENT",
      discount_value: String(voucher.discount_value ?? ""),
      max_discount_amount: voucher.max_discount_amount == null ? "" : String(voucher.max_discount_amount),
      min_order_amount: String(voucher.min_order_amount ?? 0),
      route_filter: voucher.route_filter || "",
      usage_limit: String(voucher.usage_limit ?? 100),
      per_user_limit: String(voucher.per_user_limit ?? 1),
      start_date: toDateTimeLocalValue(voucher.start_date),
      end_date: toDateTimeLocalValue(voucher.end_date),
    });
    setVoucherRouteSearch(voucher.route_filter || "");
    setVoucherFormError("");
    setShowVoucherRouteOptions(false);
    setShowCreateVoucher(true);
  };

  const deactivateVoucher = async (voucher) => {
    if (!window.confirm(`Vô hiệu hóa voucher ${voucher.code}?`)) return;
    try {
      setDeactivatingVoucherId(voucher.id);
      const response = await fetch(
        `${API_GATEWAY}/api/vouchers/${voucher.id}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${authToken}` } },
      );
      const result = await response.json();
      if (!response.ok || result.success !== true)
        throw new Error(result.message || "Không thể vô hiệu hóa voucher.");
      setNotice(result.message || `Đã vô hiệu hóa ${voucher.code}.`);
      setVoucherRefresh((v) => v + 1);
    } catch (error) {
      setNotice(error.message || "Không thể kết nối đến máy chủ.");
    } finally {
      setDeactivatingVoucherId(null);
    }
  };

  const section =
    navItems.find((item) => item.id === active)?.label ||
    (active === "reviews"
      ? "Đánh giá khách hàng"
      : active === "vouchers"
        ? "Tạo voucher"
        : active === "analytics"
          ? "Báo cáo & thống kê"
          : "Tổng quan");

  const search = query.trim().toLowerCase();

  // Danh sách tuyến duy nhất được suy ra từ các chuyến xe thực tế của Trip Service.
  const availableVoucherRoutes = useMemo(() => {
    const routeMap = new Map();
    trips.forEach((trip) => {
      const routeName = String(trip.route || "").trim();
      if (routeName && routeName !== "Chưa có thông tin tuyến") {
        const key = routeName.toLocaleLowerCase("vi-VN");
        if (!routeMap.has(key)) routeMap.set(key, routeName);
      }
    });
    return Array.from(routeMap.values()).sort((a, b) =>
      a.localeCompare(b, "vi-VN"),
    );
  }, [trips]);

  const filteredVoucherRoutes = useMemo(() => {
    const keyword = voucherRouteSearch.trim().toLocaleLowerCase("vi-VN");
    if (!keyword) return availableVoucherRoutes;
    return availableVoucherRoutes.filter((route) =>
      route.toLocaleLowerCase("vi-VN").includes(keyword),
    );
  }, [availableVoucherRoutes, voucherRouteSearch]);

  const filteredUsers = useMemo(
    () =>
      users.filter((u) => {
        const matchesRole =
          userRoleFilter === "ALL" || u.role === userRoleFilter;
        const matchesSearch = [u.name, u.email, u.phone, roleName(u.role)]
          .join(" ")
          .toLowerCase()
          .includes(search);
        return matchesRole && matchesSearch;
      }),
    [users, search, userRoleFilter],
  );

  const filteredNotifications = useMemo(
    () =>
      notifications.filter((item) =>
        [
          item.booking_code,
          item.recipient_email,
          item.recipient_phone,
          item.subject,
          item.content,
          item.type,
          item.status,
        ]
          .join(" ")
          .toLowerCase()
          .includes(search),
      ),
    [notifications, search],
  );

  // Reviews đã được lọc và phân trang tại Trip Service.
  const filteredReviews = reviews;

  const filteredTrips = useMemo(
    () =>
      trips.filter((t) =>
        [t.route, t.bus, t.driver, statusName(t.status)]
          .join(" ")
          .toLowerCase()
          .includes(search),
      ),
    [trips, search],
  );

  const filteredBookings = useMemo(
    () =>
      bookings.filter((b) =>
        [b.code, b.customer, b.phone, b.trip, b.seats]
          .join(" ")
          .toLowerCase()
          .includes(search),
      ),
    [bookings, search],
  );

  // Tìm kiếm giao dịch thanh toán
  const filteredPayments = useMemo(
    () =>
      payments.filter((p) =>
        [
          p.code,
          p.booking,
          p.customer,
          p.phone,
          p.method,
          p.route,
          statusName(p.status),
        ]
          .join(" ")
          .toLowerCase()
          .includes(search),
      ),
    [payments, search],
  );

  // Tìm kiếm xe
  const filteredBuses = useMemo(
    () =>
      buses.filter((b) =>
        [b.plate, b.type, statusName(b.status)]
          .join(" ")
          .toLowerCase()
          .includes(search),
      ),
    [buses, search],
  );

  // Cập nhật trạng thái xe trong MySQL
  const updateBus = async (id, status) => {
    if (!authToken) {
      setNotice("Không tìm thấy token. Vui lòng đăng nhập lại.");
      return;
    }

    try {
      setUpdatingBusId(id);
      setNotice("");

      const response = await fetch(
        `${API_GATEWAY}/api/trips/admin/buses/${id}/status`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${authToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status }),
        },
      );

      const data = await response.json();

      if (!response.ok || data.status !== "success") {
        throw new Error(data.message || "Không thể cập nhật trạng thái xe.");
      }

      setBuses((list) =>
        list.map((bus) => (bus.id === id ? { ...bus, status } : bus)),
      );

      setNotice(data.message || "Cập nhật trạng thái xe thành công.");
    } catch (error) {
      console.error("Update bus status error:", error);
      setNotice(error.message || "Không thể kết nối đến máy chủ.");
    } finally {
      setUpdatingBusId(null);
    }
  };

  // Admin tạo tài khoản tài xế; mật khẩu tạm chỉ hiển thị một lần sau khi tạo.
  const createDriverAccount = async (event) => {
    event.preventDefault();
    if (!authToken) {
      setDriverFormError("Không tìm thấy token. Vui lòng đăng nhập lại.");
      return;
    }
    if (!/^0\d{9}$/.test(String(driverForm.phone || "").trim())) {
      setDriverFormError(
        "Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0 (VD: 0912345678).",
      );
      return;
    }
    try {
      setCreatingDriver(true);
      setDriverFormError("");
      const response = await fetch(
        `${API_GATEWAY}/api/users/admin/drivers`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${authToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(driverForm),
        },
      );
      const data = await response.json();
      if (!response.ok || !data.success)
        throw new Error(data.message || "Không thể tạo tài khoản tài xế.");
      setCreatedDriverCredentials(data.data);
      setUsers((list) => [
        {
          id: Number(data.data.user_id),
          name: data.data.full_name,
          email: data.data.email,
          phone: data.data.phone,
          role: "DRIVER",
          active: true,
        },
        ...list,
      ]);
      setDriverForm({
        full_name: "",
        email: "",
        phone: "",
        license_number: "",
        experience_years: "1",
      });
      setNotice("Tạo tài khoản tài xế thành công.");
    } catch (error) {
      setDriverFormError(error.message || "Không thể kết nối đến máy chủ.");
    } finally {
      setCreatingDriver(false);
    }
  };

  const saveEditedUser = async (event) => {
    event.preventDefault();
    if (!editingUser || !authToken) return;
    setSavingUser(true); setEditUserError("");
    try {
      const response = await fetch(`${API_GATEWAY}/api/users/admin/users/${editingUser.id}`, {
        method: "PUT", headers: { Authorization: `Bearer ${authToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: editingUser.full_name, email: editingUser.email, phone: editingUser.phone, membership_tier: editingUser.membership_tier, loyalty_points: Number(editingUser.loyalty_points) }),
      });
      const data = await response.json();
      if (!response.ok || data.success === false) throw new Error(data.message || "Không thể cập nhật tài khoản.");
      setUsers(items => items.map(u => u.id === editingUser.id ? { ...u, name: editingUser.full_name.trim(), email: editingUser.email.trim(), phone: editingUser.phone.trim(), membership_tier: data.data?.membership_tier || editingUser.membership_tier, loyalty_points: Number(data.data?.loyalty_points ?? editingUser.loyalty_points) } : u));
      setEditingUser(null); setNotice("Đã cập nhật thông tin và hạng hội viên.");
    } catch (error) { setEditUserError(error.message || "Không thể cập nhật tài khoản."); }
    finally { setSavingUser(false); }
  };

  // Khóa / mở khóa tài khoản bằng API Backend
  const toggleUser = async (id) => {
    const selectedUser = users.find((u) => u.id === id);

    if (!selectedUser || selectedUser.role === "ADMIN") {
      return;
    }

    if (!authToken) {
      setNotice("Không tìm thấy token. Vui lòng đăng nhập lại.");
      return;
    }

    const newActive = !selectedUser.active;

    try {
      setUpdatingUserId(id);
      setNotice("");

      const response = await fetch(
        `${API_GATEWAY}/api/users/admin/users/${id}/status`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${authToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            active: newActive,
          }),
        },
      );

      const data = await response.json();

      if (!response.ok || data.status !== "success") {
        throw new Error(
          data.message || "Không thể cập nhật trạng thái tài khoản.",
        );
      }

      setUsers((list) =>
        list.map((u) => (u.id === id ? { ...u, active: newActive } : u)),
      );

      setNotice(
        newActive
          ? `Đã mở khóa tài khoản ${selectedUser.name}.`
          : `Đã khóa tài khoản ${selectedUser.name}.`,
      );
    } catch (error) {
      console.error("Update user status error:", error);
      setNotice(error.message || "Không thể kết nối đến máy chủ.");
    } finally {
      setUpdatingUserId(null);
    }
  };

  // Xóa mềm tài khoản bằng API Backend
  const deleteUser = async (id) => {
    const selectedUser = users.find((u) => u.id === id);

    if (!selectedUser || selectedUser.role === "ADMIN") {
      return;
    }

    const confirmed = window.confirm(
      `Bạn có chắc chắn muốn xóa tài khoản "${selectedUser.name}" không?\n\nTài khoản sẽ không thể đăng nhập lại. Dữ liệu lịch sử đặt vé vẫn được giữ lại.`,
    );

    if (!confirmed) return;

    if (!authToken) {
      setNotice("Không tìm thấy token. Vui lòng đăng nhập lại.");
      return;
    }

    try {
      setDeletingUserId(id);
      setNotice("");

      const response = await fetch(
        `${API_GATEWAY}/api/users/admin/users/${id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok || data.status !== "success") {
        throw new Error(data.message || "Không thể xóa tài khoản.");
      }

      setUsers((list) => list.filter((u) => u.id !== id));
      setNotice("Đã xóa tài khoản thành công.");
    } catch (error) {
      console.error("Delete user error:", error);
      setNotice(error.message || "Không thể kết nối đến máy chủ.");
    } finally {
      setDeletingUserId(null);
    }
  };

  // Cập nhật trạng thái chuyến xe trong MySQL thông qua Backend
  const updateTrip = async (id, status) => {
    if (!authToken) {
      setNotice("Không tìm thấy token. Vui lòng đăng nhập lại.");
      return;
    }

    try {
      setUpdatingTripId(id);
      setNotice("");

      const response = await fetch(
        `${API_GATEWAY}/api/trips/admin/trips/${id}/status`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${authToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status }),
        },
      );

      const data = await response.json();

      if (!response.ok || data.status !== "success") {
        throw new Error(
          data.message || "Không thể cập nhật trạng thái chuyến xe.",
        );
      }

      setTrips((list) =>
        list.map((trip) =>
          trip.id === id
            ? { ...trip, status: data.trip?.status || status }
            : trip,
        ),
      );

      setNotice(data.message || "Đã cập nhật trạng thái chuyến xe thành công.");
    } catch (error) {
      console.error("Update trip status error:", error);
      setNotice(error.message || "Không thể kết nối đến máy chủ.");
    } finally {
      setUpdatingTripId(null);
    }
  };

  // Hàm render (không phải component) vì cần dùng state của AdminDashboard; gọi bằng renderSidebarContent()
  const renderSidebarContent = () => (
    <>
      <div className="flex min-h-24 items-center gap-4 border-b border-white/10 px-5">
        {/* Đặt logo PNG tại client-web/public/logo.png */}
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#B1D99A] shadow-sm">
          <img
            src="/logo.png"
            alt="GreenC logo"
            className="h-full w-full object-contain p-1"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        </div>

        <div>
          <p className="text-lg font-black tracking-tight text-white">GreenC</p>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#DAE5C7]">
            Admin Console
          </p>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-7 [scrollbar-width:thin] [scrollbar-color:#B1D99A_#054241]">
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
          Quản lý hệ thống
        </p>

        <nav className="space-y-1">
          {navItems.map((item) => {
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActive(item.id);
                  setQuery("");
                  setMobileOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${
                  active === item.id
                    ? "bg-[#B1D99A] text-[#601800] shadow-lg shadow-black/10"
                    : "text-slate-300 hover:bg-[#B1D99A]/15 hover:text-white"
                }`}
              >
                <span className="pl-1">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <p className="mb-3 mt-7 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
          Other
        </p>
        <nav className="space-y-1">
          <button
            type="button"
            onClick={() => {
              setActive("reviews");
              setQuery("");
              setMobileOpen(false);
            }}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${active === "reviews" ? "bg-[#B1D99A] text-[#601800] shadow-lg shadow-black/10" : "text-slate-300 hover:bg-[#B1D99A]/15 hover:text-white"}`}
          >
            <span className="pl-1">Đánh giá khách hàng</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActive("vouchers");
              setQuery("");
              setMobileOpen(false);
            }}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${active === "vouchers" ? "bg-[#B1D99A] text-[#601800] shadow-lg shadow-black/10" : "text-slate-300 hover:bg-[#B1D99A]/15 hover:text-white"}`}
          >
            <span className="pl-1">Tạo voucher</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActive("analytics");
              setQuery("");
              setMobileOpen(false);
            }}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${active === "analytics" ? "bg-[#B1D99A] text-[#601800] shadow-lg shadow-black/10" : "text-slate-300 hover:bg-[#B1D99A]/15 hover:text-white"}`}
          >
            <span className="pl-1">Báo cáo & thống kê</span>
          </button>
        </nav>
      </div>

      <div className="mt-auto border-t border-white/10 p-4">
        <div className="mb-4 flex items-center gap-3 rounded-xl bg-white/5 p-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#DAE5C7] font-black text-[#054241]">
            {(user?.fullName || "A").charAt(0)}
          </div>

          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">
              {user?.fullName || "Quản trị viên"}
            </p>
            <p className="text-xs text-slate-400">Administrator</p>
          </div>
        </div>

        {onSwitchToUserView && (
          <button
            type="button"
            onClick={onSwitchToUserView}
            className="mb-1.5 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#DAE5C7] hover:bg-[#B1D99A]/30 hover:text-white transition"
          >
            <ArrowUpRight className="h-4 w-4" />
            Giao diện khách hàng
          </button>
        )}

        <button
          onClick={onLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-300 hover:bg-rose-500/10 hover:text-rose-300"
        >
          <LogOut className="h-4 w-4" />
          Đăng xuất
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-[#F4F3EE] text-[#054241]">
      {mobileOpen && (
        <button
          aria-label="Đóng menu"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-hidden bg-[#054241] transition-transform lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {renderSidebarContent()}
      </aside>

      <div className="min-h-screen lg:pl-64">
        <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-[#DAE5C7] bg-[#F8FAFC]/95 px-4 backdrop-blur md:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div>
              <p className="text-xs font-semibold text-slate-400">
                GreenC / Quản trị
              </p>
              <h1 className="text-xl font-black text-slate-900">{section}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-500 sm:flex">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Quyền quản trị
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotice("")}
                title={notice || "Thông báo thao tác gần đây"}
                className="relative rounded-xl border border-slate-200 p-2.5 text-slate-500 hover:bg-slate-50"
              >
                <Bell className="h-4 w-4" />
                {notice && (
                  <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                )}
              </button>
              {notice && (
                <div className="absolute right-0 top-12 z-50 w-72 rounded-xl border border-emerald-200 bg-white p-3 text-sm text-slate-700 shadow-xl">
                  <div className="flex items-start gap-2">
                    <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <p className="font-medium">{notice}</p>
                    <button
                      type="button"
                      onClick={() => setNotice("")}
                      className="ml-auto text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-2 pl-6 text-[11px] text-slate-400">
                    Thông báo sẽ tự ẩn sau vài giây
                  </p>
                </div>
              )}
            </div>

            <div className="hidden h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-sm font-black text-emerald-800 sm:flex">
              {(user?.fullName || "A").charAt(0)}
            </div>
          </div>
        </header>

        <main className="admin-theme-content mx-auto max-w-7xl p-4 md:p-8">
          {active !== "overview" && (
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-black text-slate-900">{section}</h2>

                <p className="text-sm text-slate-500">
                  Theo dõi và quản lý dữ liệu {section.toLowerCase()} của
                  GreenC.
                </p>
              </div>

              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                {active === "users" && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateDriver(true);
                      setCreatedDriverCredentials(null);
                      setDriverFormError("");
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#B1D99A] px-4 py-2.5 text-sm font-bold text-[#601800] shadow-sm hover:bg-[#054241] hover:text-white"
                  >
                    <Users className="h-4 w-4" /> + Tạo tài xế
                  </button>
                )}
                <div className="relative w-full sm:max-w-xs">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                  <input
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      if (active === "reviews") setReviewPage(1);
                    }}
                    placeholder="Tìm kiếm..."
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#B1D99A] focus:ring-2 focus:ring-[#DAE5C7]/30"
                  />
                </div>
              </div>
            </div>
          )}

          {active === "overview" && (
            <>
              <div className="mb-7 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <p className="text-sm font-medium text-[#71695E]">
                    Xin chào, {user?.fullName || "Quản trị viên"} 👋
                  </p>

                  <h2 className="mt-1 text-2xl font-black tracking-tight text-[#054241]">
                    Tổng quan hệ thống
                  </h2>

                  <p className="mt-1 text-sm text-[#71695E]">
                    Tình hình hoạt động của nền tảng đặt vé xe.
                  </p>
                </div>

                <div className="inline-flex items-center gap-2 self-start rounded-xl border border-[#DAE5C7] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#054241]">
                  <CalendarDays className="h-4 w-4" />
                  {new Date().toLocaleDateString("vi-VN", {
                    month: "long",
                    year: "numeric",
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {dashboardError && (
                  <div className="col-span-full rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    <div className="font-semibold">
                      Không thể tải dữ liệu Dashboard
                    </div>
                    <div className="mt-1">{dashboardError}</div>
                  </div>
                )}

                <StatCard
                  title="Tổng tài khoản"
                  value={
                    dashboardLoading
                      ? "Đang tải..."
                      : dashboardError
                        ? "—"
                        : (overview?.totalUsers ?? 0)
                  }
                  note={
                    dashboardLoading
                      ? "Đang lấy dữ liệu..."
                      : dashboardError
                        ? "Không thể tải dữ liệu"
                        : `${overview?.totalDrivers ?? 0} tài xế`
                  }
                />

                <StatCard
                  title="Chuyến xe"
                  value={
                    dashboardLoading
                      ? "Đang tải..."
                      : dashboardError
                        ? "—"
                        : (overview?.totalTrips ?? 0)
                  }
                  note={
                    dashboardLoading
                      ? "Đang lấy dữ liệu..."
                      : dashboardError
                        ? "Không thể tải dữ liệu"
                        : `${overview?.scheduledTrips ?? 0} chuyến đã lên lịch`
                  }
                />

                <StatCard
                  title="Đơn đặt vé"
                  value={
                    dashboardLoading
                      ? "Đang tải..."
                      : dashboardError
                        ? "—"
                        : (overview?.totalBookings ?? 0)
                  }
                  note={
                    dashboardLoading
                      ? "Đang lấy dữ liệu..."
                      : dashboardError
                        ? "Không thể tải dữ liệu"
                        : `${overview?.confirmedBookings ?? 0} đơn đã xác nhận`
                  }
                />

                <StatCard
                  title="Doanh thu đã ghi nhận"
                  value={
                    dashboardLoading
                      ? "Đang tải..."
                      : dashboardError
                        ? "—"
                        : money(overview?.totalRevenue ?? 0)
                  }
                  note={
                    dashboardLoading
                      ? "Đang lấy dữ liệu..."
                      : dashboardError
                        ? "Không thể tải dữ liệu"
                        : `${overview?.successfulPayments ?? 0} giao dịch thành công`
                  }
                />

                {/* BIỂU ĐỒ THỐNG KÊ - chỉ giữ hai chỉ số chính */}
                <div className="col-span-full mt-6 grid grid-cols-1 gap-5 xl:grid-cols-2">
                  {dashboardLoading ? (
                    <div className="col-span-full rounded-2xl border border-[#DAE5C7] bg-[#F8FAFC] p-8 text-center text-[#601800]">
                      Đang tải dữ liệu biểu đồ...
                    </div>
                  ) : dashboardError ? (
                    <div className="col-span-full rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-rose-700">
                      Không thể tải dữ liệu biểu đồ.
                    </div>
                  ) : (
                    <>
                      <section className="rounded-2xl border border-[#DAE5C7] bg-[#F8FAFC] p-5 shadow-[0_8px_24px_rgba(39,48,43,0.04)]">
                        <div className="mb-5">
                          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#601800]">
                            Hiệu quả kinh doanh
                          </p>
                          <h3 className="mt-1 text-lg font-bold tracking-tight text-[#054241]">
                            Doanh thu 6 tháng gần nhất
                          </h3>
                          <p className="mt-1 text-sm text-[#71695E]">
                            Thống kê từ các giao dịch thanh toán thành công
                          </p>
                        </div>
                        <div className="h-72 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart
                              data={chartData.monthlyData}
                              margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                            >
                              <CartesianGrid
                                stroke="#DCE7ED"
                                strokeDasharray="3 5"
                                vertical={false}
                              />
                              <XAxis
                                dataKey="label"
                                tick={{ fill: "#71695E", fontSize: 12 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <YAxis
                                tick={{ fill: "#71695E", fontSize: 11 }}
                                tickFormatter={(value) =>
                                  `${(value / 1000000).toFixed(1)}tr`
                                }
                                axisLine={false}
                                tickLine={false}
                              />
                              <Tooltip
                                formatter={(value) => [
                                  money(value),
                                  "Doanh thu",
                                ]}
                                labelFormatter={(label) =>
                                  `Tháng ${label.replace("T", "")}`
                                }
                                contentStyle={{
                                  borderRadius: 12,
                                  border: "1px solid #DAE5C7",
                                  background: "#F8FAFC",
                                }}
                              />
                              <Line
                                type="monotone"
                                dataKey="revenue"
                                name="Doanh thu"
                                stroke="#B1D99A"
                                strokeWidth={3}
                                dot={{ r: 4, fill: "#B1D99A", strokeWidth: 0 }}
                                activeDot={{ r: 6, fill: "#B1D99A" }}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </section>

                      <section className="rounded-2xl border border-[#DAE5C7] bg-[#F8FAFC] p-5 shadow-[0_8px_24px_rgba(39,48,43,0.04)]">
                        <div className="mb-5">
                          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#601800]">
                            Hoạt động đặt chỗ
                          </p>
                          <h3 className="mt-1 text-lg font-bold tracking-tight text-[#054241]">
                            Số lượng đặt vé
                          </h3>
                          <p className="mt-1 text-sm text-[#71695E]">
                            Số đơn đặt vé trong 6 tháng gần nhất
                          </p>
                        </div>
                        <div className="h-72 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={chartData.monthlyData}
                              margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                            >
                              <CartesianGrid
                                stroke="#DCE7ED"
                                strokeDasharray="3 5"
                                vertical={false}
                              />
                              <XAxis
                                dataKey="label"
                                tick={{ fill: "#71695E", fontSize: 12 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <YAxis
                                allowDecimals={false}
                                tick={{ fill: "#71695E", fontSize: 11 }}
                                axisLine={false}
                                tickLine={false}
                              />
                              <Tooltip
                                formatter={(value) => [
                                  `${value} đơn`,
                                  "Số lượng đặt vé",
                                ]}
                                labelFormatter={(label) =>
                                  `Tháng ${label.replace("T", "")}`
                                }
                                contentStyle={{
                                  borderRadius: 12,
                                  border: "1px solid #DAE5C7",
                                  background: "#F8FAFC",
                                }}
                              />
                              <Bar
                                dataKey="totalBookings"
                                name="Số đơn"
                                fill="#DAE5C7"
                                radius={[7, 7, 0, 0]}
                                maxBarSize={48}
                              />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </section>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-7 grid gap-6 xl:grid-cols-[1.5fr_1fr]">
                <section className="rounded-2xl border border-[#DAE5C7] bg-[#F8FAFC] p-5 shadow-[0_8px_24px_rgba(39,48,43,0.04)]">
                  <div className="mb-5 flex items-center justify-between">
                    <div>
                      <h3 className="font-black text-[#054241]">
                        Đơn đặt vé gần đây
                      </h3>
                      <p className="mt-1 text-xs text-[#71695E]">
                        5 đơn đặt vé mới nhất từ cơ sở dữ liệu
                      </p>
                    </div>

                    <button
                      onClick={() => setActive("bookings")}
                      className="text-xs font-bold text-[#601800] hover:text-[#601800]"
                    >
                      Xem tất cả <ArrowUpRight className="inline h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-sm">
                      <thead className="text-xs uppercase text-slate-400">
                        <tr>
                          <th className="pb-3 font-semibold">Mã đặt vé</th>
                          <th className="pb-3 font-semibold">Khách hàng</th>
                          <th className="pb-3 font-semibold">Tổng tiền</th>
                          <th className="pb-3 font-semibold">Trạng thái</th>
                        </tr>
                      </thead>

                      <tbody>
                        {recentBookingsLoading ? (
                          <tr>
                            <td
                              colSpan="4"
                              className="border-t border-slate-100 py-8 text-center text-slate-400"
                            >
                              Đang tải đơn đặt vé...
                            </td>
                          </tr>
                        ) : recentBookingsError ? (
                          <tr>
                            <td
                              colSpan="4"
                              className="border-t border-slate-100 py-8 text-center text-rose-500"
                            >
                              {recentBookingsError}
                            </td>
                          </tr>
                        ) : recentBookings.length === 0 ? (
                          <tr>
                            <td
                              colSpan="4"
                              className="border-t border-slate-100 py-8 text-center text-slate-400"
                            >
                              Chưa có đơn đặt vé nào.
                            </td>
                          </tr>
                        ) : (
                          recentBookings.map((b) => (
                            <tr
                              key={b.id}
                              className="border-t border-slate-100"
                            >
                              <td className="py-3 font-bold text-[#054241]">
                                {b.bookingCode || b.code}
                              </td>
                              <td className="py-3 text-[#054241]">
                                {b.customerName || b.customer}
                              </td>
                              <td className="py-3 font-bold">
                                {money(b.totalAmount ?? b.amount)}
                              </td>
                              <td className="py-3">
                                <StatusBadge value={b.status} />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="rounded-2xl border border-[#DAE5C7] bg-[#F8FAFC] p-5 shadow-[0_8px_24px_rgba(39,48,43,0.04)]">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-black text-[#054241]">
                        Tình hình vận hành
                      </h3>
                      <p className="mt-1 text-xs text-[#71695E]">
                        Số liệu vận hành theo kỳ được chọn
                      </p>
                    </div>

                    <select
                      value={dashboardPeriod}
                      onChange={(event) =>
                        setDashboardPeriod(event.target.value)
                      }
                      className="rounded-lg border border-[#DAE5C7] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#601800] outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-100"
                      aria-label="Chọn kỳ thống kê vận hành"
                    >
                      <option value="month">Tháng này</option>
                      <option value="quarter">Quý này</option>
                    </select>
                  </div>

                  <div className="mt-5 space-y-4">
                    {[
                      {
                        label: "Tài xế đang hoạt động",
                        value: overview?.activeDrivers ?? 0,
                        total: overview?.totalDrivers ?? 0,
                        color: "bg-[#B1D99A]",
                      },
                      {
                        label: "Chuyến đã lên lịch",
                        value: overview?.scheduledTrips ?? 0,
                        total: overview?.totalTrips ?? 0,
                        color: "bg-[#B1D99A]",
                      },
                      {
                        label: "Đơn đã xác nhận",
                        value: overview?.confirmedBookings ?? 0,
                        total: overview?.totalBookings ?? 0,
                        color: "bg-[#DAE5C7]",
                      },
                    ].map((item) => (
                      <div key={item.label}>
                        <div className="mb-2 flex justify-between text-xs">
                          <span className="font-semibold text-[#054241]">
                            {item.label}
                          </span>
                          <span className="font-bold text-[#054241]">
                            {dashboardLoading
                              ? "Đang tải..."
                              : dashboardError
                                ? "—"
                                : `${item.value}/${item.total}`}
                          </span>
                        </div>

                        <div className="h-2 overflow-hidden rounded-full bg-[#DAE5C7]">
                          <div
                            className={`h-full rounded-full ${item.color}`}
                            style={{
                              width:
                                !dashboardLoading &&
                                !dashboardError &&
                                item.total
                                  ? `${(item.value / item.total) * 100}%`
                                  : "0%",
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}

          {/* QUẢN LÝ TÀI KHOẢN */}
          {active === "users" && (
            <>
              <div className="mb-5 flex flex-wrap gap-2">
                {[
                  { id: "ALL", label: "Tất cả", count: users.length },
                  {
                    id: "DRIVER",
                    label: "Tài xế",
                    count: users.filter((u) => u.role === "DRIVER").length,
                  },
                  {
                    id: "CUSTOMER",
                    label: "Khách hàng",
                    count: users.filter((u) => u.role === "CUSTOMER").length,
                  },
                  {
                    id: "ADMIN",
                    label: "Admin",
                    count: users.filter((u) => u.role === "ADMIN").length,
                  },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setUserRoleFilter(tab.id)}
                    className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                      userRoleFilter === tab.id
                        ? "bg-[#B1D99A] text-[#601800] shadow-sm"
                        : "border border-slate-200 bg-white text-slate-600 hover:border-[#DAE5C7] hover:text-[#601800]"
                    }`}
                  >
                    {tab.label}
                    <span
                      className={`ml-2 rounded-full px-2 py-0.5 text-xs ${
                        userRoleFilter === tab.id
                          ? "bg-white/40"
                          : "bg-slate-100"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>
              <TableWrap>
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      {[
                        "Tài khoản",
                        "Liên hệ",
                        "Vai trò",
                        "Hội viên",
                        "Trạng thái",
                        "Thao tác",
                      ].map((h) => (
                        <th key={h} className="px-5 py-4 font-bold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {usersLoading ? (
                      <tr>
                        <td
                          colSpan="6"
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          Đang tải danh sách tài khoản...
                        </td>
                      </tr>
                    ) : usersError ? (
                      <tr>
                        <td
                          colSpan="6"
                          className="px-5 py-10 text-center text-rose-500"
                        >
                          {usersError}
                        </td>
                      </tr>
                    ) : filteredUsers.length === 0 ? (
                      <tr>
                        <td
                          colSpan="6"
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          Không tìm thấy tài khoản phù hợp.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr key={u.id} className="border-t border-slate-100">
                          <td className="px-5 py-4">
                            <p className="font-bold text-slate-900">{u.name}</p>
                            <p className="text-xs text-slate-500">{u.email}</p>
                          </td>

                          <td className="px-5 py-4 text-slate-600">
                            {u.phone || "—"}
                          </td>

                          <td className="px-5 py-4">
                            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold">
                              {roleName(u.role)}
                            </span>
                          </td>

                          <td className="px-5 py-4">
                            <div className="font-bold text-slate-700">{({ BRONZE: "Đồng", SILVER: "Bạc", GOLD: "Vàng" })[u.membership_tier] || u.membership_tier || "—"}</div>
                            <div className="text-xs text-slate-500">{Number(u.loyalty_points || 0).toLocaleString("vi-VN")} điểm</div>
                          </td>
                          <td className="px-5 py-4"><StatusBadge value={u.active ? "ACTIVE" : "INACTIVE"} /></td>

                          <td className="px-5 py-4">
                            <div className="flex flex-wrap gap-2">
                              <button type="button" onClick={() => { setEditUserError(""); setEditingUser({ id:u.id, full_name:u.name||"", email:u.email||"", phone:u.phone||"", membership_tier:u.membership_tier||"BRONZE", loyalty_points:Number(u.loyalty_points||0) }); }} className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50">Sửa</button>
                              <button
                                type="button"
                                disabled={
                                  u.role === "ADMIN" ||
                                  updatingUserId === u.id ||
                                  deletingUserId === u.id
                                }
                                onClick={() => toggleUser(u.id)}
                                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {updatingUserId === u.id
                                  ? "Đang cập nhật..."
                                  : u.role === "ADMIN"
                                    ? "Quản trị viên"
                                    : u.active
                                      ? "Khóa tài khoản"
                                      : "Mở khóa"}
                              </button>

                              <button
                                type="button"
                                disabled={
                                  u.role === "ADMIN" ||
                                  updatingUserId === u.id ||
                                  deletingUserId === u.id
                                }
                                onClick={() => deleteUser(u.id)}
                                className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                {deletingUserId === u.id
                                  ? "Đang xóa..."
                                  : "Xóa"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </TableWrap>

              {showCreateDriver && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
                  onMouseDown={(e) => {
                    if (e.target === e.currentTarget)
                      setShowCreateDriver(false);
                  }}
                >
                  <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
                    <div className="mb-5 flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-black text-slate-900">
                          Tạo tài khoản tài xế
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          Thông tin đăng nhập tạm sẽ được hệ thống tạo tự động.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCreateDriver(false)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                    {createdDriverCredentials ? (
                      <div className="space-y-4">
                        <div className="rounded-xl border border-[#DAE5C7] bg-[#DAE5C7] p-4 text-sm text-[#601800]">
                          Tài khoản đã được tạo. Hãy sao chép và gửi thông tin
                          này cho tài xế qua kênh riêng an toàn. Mật khẩu chỉ
                          hiển thị trong lần này.
                        </div>
                        <div className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm">
                          {[
                            ["Mã tài xế", createdDriverCredentials.driver_code],
                            ["Họ tên", createdDriverCredentials.full_name],
                            ["Email đăng nhập", createdDriverCredentials.email],
                            [
                              "Mật khẩu tạm",
                              createdDriverCredentials.temporary_password,
                            ],
                          ].map(([label, value]) => (
                            <div key={label}>
                              <p className="text-xs font-semibold text-slate-500">
                                {label}
                              </p>
                              <p className="mt-1 break-all font-bold text-slate-900">
                                {value}
                              </p>
                            </div>
                          ))}
                        </div>
                        <p className="text-xs text-amber-700">
                          Tài xế bắt buộc đổi mật khẩu sau khi đăng nhập lần
                          đầu.
                        </p>
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              navigator.clipboard
                                ?.writeText(`Mã tài xế: ${createdDriverCredentials.driver_code}
Email: ${createdDriverCredentials.email}
Mật khẩu tạm: ${createdDriverCredentials.temporary_password}`)
                            }
                            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
                          >
                            Sao chép thông tin
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowCreateDriver(false);
                              setCreatedDriverCredentials(null);
                            }}
                            className="rounded-xl bg-[#B1D99A] px-4 py-2.5 text-sm font-bold text-[#601800] hover:bg-[#054241] hover:text-white"
                          >
                            Hoàn tất
                          </button>
                        </div>
                      </div>
                    ) : (
                      <form
                        onSubmit={createDriverAccount}
                        className="space-y-4"
                      >
                        <div className="grid gap-4 sm:grid-cols-2">
                          {[
                            ["full_name", "Họ và tên", "Nguyễn Văn A", "text"],
                            ["email", "Email", "driver@example.com", "email"],
                            ["phone", "Số điện thoại", "09xxxxxxxx", "tel"],
                            [
                              "license_number",
                              "Số giấy phép lái xe (GPLX)",
                              "Số GPLX",
                              "text",
                            ],
                          ].map(([key, label, placeholder, type]) => (
                            <label key={key} className="block">
                              <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                                {label} <span className="text-rose-500">*</span>
                              </span>
                              <input
                                required
                                type={type}
                                value={driverForm[key]}
                                inputMode={
                                  key === "phone" ? "numeric" : undefined
                                }
                                maxLength={key === "phone" ? 10 : undefined}
                                pattern={
                                  key === "phone" ? "0[0-9]{9}" : undefined
                                }
                                onChange={(e) =>
                                  setDriverForm((f) => ({
                                    ...f,
                                    [key]:
                                      key === "phone"
                                        ? e.target.value
                                            .replace(/\D/g, "")
                                            .slice(0, 10)
                                        : e.target.value,
                                  }))
                                }
                                placeholder={placeholder}
                                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#B1D99A] focus:ring-2 focus:ring-[#DAE5C7]/30"
                              />
                            </label>
                          ))}
                          <label className="block sm:col-span-2">
                            <span className="mb-1.5 block text-sm font-semibold text-slate-700">
                              Số năm kinh nghiệm
                            </span>
                            <input
                              type="number"
                              min="0"
                              max="60"
                              value={driverForm.experience_years}
                              onChange={(e) =>
                                setDriverForm((f) => ({
                                  ...f,
                                  experience_years: e.target.value,
                                }))
                              }
                              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#B1D99A] focus:ring-2 focus:ring-[#DAE5C7]/30"
                            />
                          </label>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                          Mã tài xế được sinh tự động theo dạng DRV000001. Mật
                          khẩu tạm được tạo ngẫu nhiên và tài xế phải đổi ở lần
                          đăng nhập đầu tiên.
                        </div>
                        {driverFormError && (
                          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                            {driverFormError}
                          </p>
                        )}
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowCreateDriver(false)}
                            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600"
                          >
                            Hủy
                          </button>
                          <button
                            type="submit"
                            disabled={creatingDriver}
                            className="rounded-xl bg-[#B1D99A] px-4 py-2.5 text-sm font-bold text-[#601800] hover:bg-[#054241] hover:text-white disabled:opacity-50"
                          >
                            {creatingDriver ? "Đang tạo..." : "Tạo tài khoản"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {editingUser && active === "users" && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4">
              <form onSubmit={saveEditedUser} className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
                <div className="flex items-center justify-between"><div><h3 className="text-lg font-black text-slate-900">Chỉnh sửa tài khoản</h3><p className="text-sm text-slate-500">Cập nhật thông tin cá nhân và quyền lợi hội viên.</p></div><button type="button" onClick={()=>setEditingUser(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button></div>
                {editUserError && <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{editUserError}</div>}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm font-semibold text-slate-600">Họ và tên<input required value={editingUser.full_name} onChange={e=>setEditingUser({...editingUser,full_name:e.target.value})} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal text-slate-900"/></label>
                  <label className="text-sm font-semibold text-slate-600">Email<input required type="email" value={editingUser.email} onChange={e=>setEditingUser({...editingUser,email:e.target.value})} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal text-slate-900"/></label>
                  <label className="text-sm font-semibold text-slate-600">Số điện thoại<input required value={editingUser.phone} onChange={e=>setEditingUser({...editingUser,phone:e.target.value})} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal text-slate-900"/></label>
                  <label className="text-sm font-semibold text-slate-600">Hạng hội viên<select value={editingUser.membership_tier} onChange={e=>setEditingUser({...editingUser,membership_tier:e.target.value})} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal text-slate-900"><option value="BRONZE">Đồng (BRONZE)</option><option value="SILVER">Bạc (SILVER)</option><option value="GOLD">Vàng (GOLD)</option></select></label>
                  <label className="text-sm font-semibold text-slate-600 sm:col-span-2">Điểm tích lũy<input required type="number" min="0" step="1" value={editingUser.loyalty_points} onChange={e=>setEditingUser({...editingUser,loyalty_points:e.target.value})} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal text-slate-900"/></label>
                </div>
                <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={()=>setEditingUser(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600">Hủy</button><button disabled={savingUser} className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{savingUser?"Đang lưu...":"Lưu thay đổi"}</button></div>
              </form>
            </div>
          )}

          {/* QUẢN LÝ CHUYẾN XE */}
          {active === "trips" && (
            <TableWrap>
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    {[
                      "Tuyến đường",
                      "Xe",
                      "Tài xế",
                      "Khởi hành",
                      "Giá vé",
                      "Trạng thái",
                      "Thao tác",
                    ].map((h) => (
                      <th key={h} className="px-5 py-4 font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {tripsLoading ? (
                    <tr>
                      <td
                        colSpan="7"
                        className="px-5 py-10 text-center text-slate-400"
                      >
                        Đang tải danh sách chuyến xe...
                      </td>
                    </tr>
                  ) : tripsError ? (
                    <tr>
                      <td
                        colSpan="7"
                        className="px-5 py-10 text-center text-rose-500"
                      >
                        {tripsError}
                      </td>
                    </tr>
                  ) : filteredTrips.length === 0 ? (
                    <tr>
                      <td
                        colSpan="7"
                        className="px-5 py-10 text-center text-slate-400"
                      >
                        Không tìm thấy chuyến xe phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredTrips.map((t) => (
                      <tr key={t.id} className="border-t border-slate-100">
                        <td className="px-5 py-4 font-bold">{t.route}</td>
                        <td className="px-5 py-4">{t.bus}</td>
                        <td className="px-5 py-4">{t.driver}</td>
                        <td className="px-5 py-4 text-slate-600">
                          {t.departure}
                        </td>
                        <td className="px-5 py-4 font-bold">
                          {money(t.price)}
                        </td>
                        <td className="px-5 py-4">
                          <StatusBadge value={t.status} />
                        </td>
                        <td className="px-5 py-4">
                          <select
                            value={t.status}
                            disabled={updatingTripId === t.id}
                            onChange={(e) => updateTrip(t.id, e.target.value)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs disabled:cursor-wait disabled:opacity-50"
                          >
                            <option value="SCHEDULED">SCHEDULED</option>
                            <option value="DEPARTED">DEPARTED</option>
                            <option value="COMPLETED">COMPLETED</option>
                            <option value="CANCELLED">CANCELLED</option>
                          </select>
                          {updatingTripId === t.id && (
                            <p className="mt-1 text-xs text-slate-400">
                              Đang cập nhật...
                            </p>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </TableWrap>
          )}

          {/* QUẢN LÝ ĐẶT VÉ */}
          {active === "bookings" && (
            <TableWrap>
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    {[
                      "Mã đặt vé",
                      "Khách hàng",
                      "Tuyến",
                      "Ghế",
                      "Tổng tiền",
                      "Ngày đặt",
                      "Trạng thái",
                      "Thao tác",
                    ].map((h) => (
                      <th key={h} className="px-5 py-4 font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {bookingsLoading ? (
                    <tr>
                      <td
                        colSpan="8"
                        className="px-5 py-8 text-center text-slate-400"
                      >
                        Đang tải dữ liệu đơn đặt vé...
                      </td>
                    </tr>
                  ) : bookingsError ? (
                    <tr>
                      <td
                        colSpan="8"
                        className="px-5 py-8 text-center text-rose-500"
                      >
                        {bookingsError}
                      </td>
                    </tr>
                  ) : filteredBookings.length === 0 ? (
                    <tr>
                      <td
                        colSpan="8"
                        className="px-5 py-8 text-center text-slate-400"
                      >
                        Không tìm thấy đơn đặt vé phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredBookings.map((b) => (
                      <tr key={b.id} className="border-t border-slate-100">
                        <td className="px-5 py-4 font-bold">{b.code}</td>

                        <td className="px-5 py-4">
                          <p className="font-semibold">{b.customer}</p>
                          <p className="text-xs text-slate-500">{b.phone}</p>
                        </td>

                        <td className="px-5 py-4">{b.trip}</td>
                        <td className="px-5 py-4">{b.seats}</td>

                        <td className="px-5 py-4 font-bold">
                          {money(b.amount)}
                        </td>

                        <td className="px-5 py-4 text-slate-600">{b.date}</td>

                        <td className="px-5 py-4">
                          <StatusBadge value={b.status} />
                        </td>

                        <td className="px-5 py-4">
                          <select
                            value={b.status}
                            disabled
                            title="Chưa có API cập nhật trạng thái"
                            className="cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-2 py-1.5 text-xs text-slate-400"
                          >
                            <option value={b.status}>
                              {statusName(b.status)}
                            </option>
                          </select>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </TableWrap>
          )}

          {/* QUẢN LÝ THANH TOÁN */}
          {active === "payments" && (
            <TableWrap>
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    {[
                      "Mã giao dịch",
                      "Mã đặt vé",
                      "Khách hàng",
                      "Phương thức",
                      "Số tiền",
                      "Ngày thanh toán",
                      "Trạng thái",
                    ].map((h) => (
                      <th key={h} className="px-5 py-4 font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {paymentsLoading ? (
                    <tr>
                      <td
                        colSpan="7"
                        className="px-5 py-10 text-center text-slate-400"
                      >
                        Đang tải danh sách giao dịch...
                      </td>
                    </tr>
                  ) : paymentsError ? (
                    <tr>
                      <td
                        colSpan="7"
                        className="px-5 py-10 text-center text-rose-500"
                      >
                        {paymentsError}
                      </td>
                    </tr>
                  ) : filteredPayments.length === 0 ? (
                    <tr>
                      <td
                        colSpan="7"
                        className="px-5 py-10 text-center text-slate-400"
                      >
                        Không tìm thấy giao dịch thanh toán phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredPayments.map((p) => (
                      <tr key={p.id} className="border-t border-slate-100">
                        <td className="px-5 py-4">
                          <p className="font-bold text-slate-900">{p.code}</p>
                          <p className="text-xs text-slate-400">ID: {p.id}</p>
                        </td>

                        <td className="px-5 py-4 font-semibold">{p.booking}</td>

                        <td className="px-5 py-4">
                          <p className="font-semibold text-slate-800">
                            {p.customer}
                          </p>
                          <p className="text-xs text-slate-500">{p.phone}</p>
                        </td>

                        <td className="px-5 py-4">
                          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold">
                            {p.method}
                          </span>
                        </td>

                        <td className="px-5 py-4 font-bold text-slate-900">
                          {money(p.amount)}
                        </td>

                        <td className="px-5 py-4 text-slate-600">{p.date}</td>

                        <td className="px-5 py-4">
                          <StatusBadge value={p.status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </TableWrap>
          )}

          {/* LỊCH SỬ THÔNG BÁO */}
          {active === "notifications" && (
            <section className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    label: "Tổng thông báo",
                    value: notifications.length,
                    tone: "text-slate-900",
                    icon: Bell,
                  },
                  {
                    label: "Đã gửi",
                    value: notifications.filter(
                      (item) => item.status === "SENT",
                    ).length,
                    tone: "text-emerald-600",
                    icon: CircleCheck,
                  },
                  {
                    label: "Chờ xử lý / lỗi",
                    value: notifications.filter(
                      (item) => item.status !== "SENT",
                    ).length,
                    tone: "text-amber-600",
                    icon: CalendarDays,
                  },
                ].map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={stat.label}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-slate-500">
                          {stat.label}
                        </p>
                        <Icon className="h-5 w-5 text-emerald-600" />
                      </div>
                      <p className={`mt-2 text-2xl font-black ${stat.tone}`}>
                        {stat.value}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-500">
                  Tối đa 50 bản ghi gần nhất từ Notification Service.
                </p>
                <button
                  type="button"
                  onClick={() => setNotificationRefresh((value) => value + 1)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:border-[#DAE5C7] hover:text-[#601800]"
                >
                  Làm mới
                </button>
              </div>

              <TableWrap>
                <table className="w-full min-w-[1050px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      {[
                        "Thời gian",
                        "Người nhận",
                        "Mã đặt vé",
                        "Loại",
                        "Nội dung",
                        "Kênh",
                        "Trạng thái",
                      ].map((heading) => (
                        <th key={heading} className="px-4 py-4 font-bold">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {notificationsLoading ? (
                      <tr>
                        <td
                          colSpan="7"
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          Đang tải lịch sử thông báo...
                        </td>
                      </tr>
                    ) : notificationsError ? (
                      <tr>
                        <td
                          colSpan="7"
                          className="px-5 py-10 text-center text-rose-500"
                        >
                          {notificationsError}
                        </td>
                      </tr>
                    ) : filteredNotifications.length === 0 ? (
                      <tr>
                        <td
                          colSpan="7"
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          Chưa có thông báo phù hợp.
                        </td>
                      </tr>
                    ) : (
                      filteredNotifications.map((item) => {
                        const dateValue = item.sent_at || item.created_at;
                        const dateLabel = dateValue
                          ? new Date(dateValue).toLocaleString("vi-VN")
                          : "—";
                        const typeLabels = {
                          BOOKING_CONFIRM: "Xác nhận đặt vé",
                          REFUND_NOTICE: "Hoàn tiền",
                          TRIP_REMINDER: "Nhắc chuyến đi",
                          DISPATCH_ALERT: "Điều phối",
                          SYSTEM: "Hệ thống",
                        };
                        return (
                          <tr
                            key={item.id}
                            className="border-t border-slate-100 align-top"
                          >
                            <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500">
                              {dateLabel}
                            </td>
                            <td className="px-4 py-4">
                              <p className="font-semibold text-slate-800">
                                {item.recipient_email || "—"}
                              </p>
                              <p className="text-xs text-slate-500">
                                {item.recipient_phone || ""}
                              </p>
                            </td>
                            <td className="px-4 py-4 font-medium text-slate-600">
                              {item.booking_code || "—"}
                            </td>
                            <td className="px-4 py-4 text-slate-600">
                              {typeLabels[item.type] || item.type || "—"}
                            </td>
                            <td className="max-w-sm px-4 py-4">
                              <p className="font-semibold text-slate-800">
                                {item.subject || "—"}
                              </p>
                              {(() => {
                                const content = item.content || "";
                                const isLong =
                                  content.length > 80 ||
                                  content.split("\n").length > 2;
                                const isExpanded = expandedNotificationIds.has(
                                  item.id,
                                );
                                return (
                                  <>
                                    <p
                                      className={`mt-1 text-xs text-slate-500 break-words ${isExpanded ? "whitespace-pre-wrap" : "line-clamp-2"}`}
                                    >
                                      {content}
                                    </p>
                                    {isLong && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedNotificationIds(
                                            (current) => {
                                              const next = new Set(current);
                                              if (next.has(item.id))
                                                next.delete(item.id);
                                              else next.add(item.id);
                                              return next;
                                            },
                                          )
                                        }
                                        className="mt-1 text-xs font-bold text-emerald-700 hover:text-emerald-900 hover:underline"
                                      >
                                        {isExpanded ? "Thu gọn" : "Xem thêm"}
                                      </button>
                                    )}
                                  </>
                                );
                              })()}
                              {item.error_message && (
                                <p className="mt-1 text-xs text-rose-600">
                                  {item.error_message}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-4 text-slate-600">
                              {item.channel || "—"}
                            </td>
                            <td className="px-4 py-4">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${item.status === "SENT" ? "bg-emerald-50 text-emerald-700" : item.status === "FAILED" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}
                              >
                                {item.status === "SENT"
                                  ? "Đã gửi"
                                  : item.status === "FAILED"
                                    ? "Thất bại"
                                    : "Đang chờ"}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </TableWrap>
            </section>
          )}

          {/* ĐÁNH GIÁ KHÁCH HÀNG */}
          {active === "analytics" && (
            <section className="space-y-5">
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">
                    Bộ lọc thời gian doanh thu
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Số liệu tổng quan, tuyến đường và tài xế lấy từ Analytic
                    Service
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                    {[
                      ["7", "7 ngày"],
                      ["30", "30 ngày"],
                      ["90", "90 ngày"],
                      ["custom", "Tùy chọn"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setAnalyticsRange(value)}
                        className={`rounded-lg px-3 py-2 text-xs font-bold ${analyticsRange === value ? "bg-[#B1D99A] text-[#601800] shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {analyticsRange === "custom" && (
                    <>
                      <label className="text-xs text-slate-500">
                        Từ ngày
                        <input
                          type="date"
                          value={analyticsFrom}
                          onChange={(e) => setAnalyticsFrom(e.target.value)}
                          className="mt-1 block rounded-lg border border-slate-200 px-2 py-2 text-sm text-slate-700"
                        />
                      </label>
                      <label className="text-xs text-slate-500">
                        Đến ngày
                        <input
                          type="date"
                          value={analyticsTo}
                          onChange={(e) => setAnalyticsTo(e.target.value)}
                          className="mt-1 block rounded-lg border border-slate-200 px-2 py-2 text-sm text-slate-700"
                        />
                      </label>
                    </>
                  )}
                </div>
              </div>

              {analyticsError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {analyticsError}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  [
                    "Doanh thu ròng",
                    money(analyticsOverview?.revenue_summary?.net_revenue),
                    Wallet,
                  ],
                  [
                    "Doanh thu gộp",
                    money(analyticsOverview?.revenue_summary?.gross_revenue),
                    TrendingUp,
                  ],
                  [
                    "Tổng hoàn tiền",
                    money(analyticsOverview?.revenue_summary?.total_refunds),
                    CreditCard,
                  ],
                  [
                    "Số vé đã bán",
                    Number(
                      analyticsOverview?.revenue_summary?.total_tickets || 0,
                    ).toLocaleString("vi-VN"),
                    Ticket,
                  ],
                ].map(([label, value, Icon]) => (
                  <div
                    key={label}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium text-slate-500">
                        {label}
                      </p>
                      <Icon className="h-4 w-4 text-emerald-600" />
                    </div>
                    <p className="mt-3 text-xl font-black text-slate-900">
                      {analyticsLoading ? "…" : value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid gap-5 xl:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-2">
                  <div className="mb-4">
                    <h3 className="font-bold text-slate-900">
                      Biểu đồ doanh thu theo ngày
                    </h3>
                    <p className="text-xs text-slate-500">
                      Doanh thu gộp và doanh thu ròng (VNĐ)
                    </p>
                  </div>
                  {analyticsLoading ? (
                    <p className="py-16 text-center text-sm text-slate-400">
                      Đang tải dữ liệu...
                    </p>
                  ) : analyticsRevenue.length ? (
                    <ResponsiveContainer width="100%" height={280}>
                      <LineChart
                        data={analyticsRevenue}
                        margin={{ top: 8, right: 16, left: 8, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="stat_date" tick={{ fontSize: 11 }} />
                        <YAxis
                          tick={{ fontSize: 11 }}
                          tickFormatter={(v) =>
                            `${(Number(v) / 1000000).toFixed(0)}tr`
                          }
                        />
                        <Tooltip formatter={(v) => money(v)} />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="gross_revenue"
                          name="Doanh thu gộp"
                          stroke="#0d9488"
                          strokeWidth={2}
                          dot={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="net_revenue"
                          name="Doanh thu ròng"
                          stroke="#2563eb"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="py-16 text-center text-sm text-slate-400">
                      Chưa có dữ liệu doanh thu trong khoảng thời gian này.
                    </p>
                  )}
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="font-bold text-slate-900">
                    Tổng quan vận hành
                  </h3>
                  <div className="mt-4 space-y-4">
                    {[
                      [
                        "Tổng số đơn",
                        analyticsOverview?.revenue_summary?.total_bookings,
                      ],
                      [
                        "Tổng số chuyến",
                        analyticsOverview?.operations_summary?.total_trips,
                      ],
                      [
                        "Tỷ lệ lấp đầy trung bình",
                        `${Number(analyticsOverview?.operations_summary?.avg_occupancy_rate || 0).toFixed(2)}%`,
                      ],
                      [
                        "Chuyến hoàn thành của tài xế",
                        analyticsOverview?.driver_summary?.completed_trips,
                      ],
                      [
                        "Điểm đánh giá tài xế",
                        Number(
                          analyticsOverview?.driver_summary
                            ?.avg_driver_rating || 0,
                        ).toFixed(2),
                      ],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 last:border-0"
                      >
                        <span className="text-sm text-slate-500">{label}</span>
                        <strong className="text-sm text-slate-900">
                          {analyticsLoading ? "…" : (value ?? 0)}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid gap-5 xl:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="font-bold text-slate-900">
                    Hiệu suất tuyến đường
                  </h3>
                  <p className="mb-3 text-xs text-slate-500">
                    Sắp xếp theo doanh thu và tỷ lệ lấp đầy
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-left text-sm">
                      <thead>
                        <tr className="border-b text-xs text-slate-400">
                          <th className="py-2">Tuyến đường</th>
                          <th className="py-2">Chuyến</th>
                          <th className="py-2">Ghế bán</th>
                          <th className="py-2">Lấp đầy</th>
                          <th className="py-2 text-right">Doanh thu</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analyticsRoutes.map((route) => (
                          <tr
                            key={route.id}
                            className="border-b border-slate-100"
                          >
                            <td className="py-3 pr-3 font-semibold text-slate-700">
                              {route.route_name}
                            </td>
                            <td>{route.total_trips}</td>
                            <td>
                              {route.seats_sold}/{route.total_seats_capacity}
                            </td>
                            <td>
                              {Number(route.occupancy_rate || 0).toFixed(1)}%
                            </td>
                            <td className="text-right font-semibold">
                              {money(route.total_revenue)}
                            </td>
                          </tr>
                        ))}
                        {!analyticsLoading && !analyticsRoutes.length && (
                          <tr>
                            <td
                              colSpan="5"
                              className="py-8 text-center text-slate-400"
                            >
                              Chưa có dữ liệu tuyến đường.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="font-bold text-slate-900">Hiệu suất tài xế</h3>
                  <p className="mb-3 text-xs text-slate-500">
                    Số chuyến hoàn thành, chuyến trễ và đánh giá
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-left text-sm">
                      <thead>
                        <tr className="border-b text-xs text-slate-400">
                          <th className="py-2">Tài xế</th>
                          <th className="py-2">Hoàn thành</th>
                          <th className="py-2">Trễ</th>
                          <th className="py-2">Hành khách</th>
                          <th className="py-2 text-right">Đánh giá</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analyticsDrivers.map((driver) => (
                          <tr
                            key={driver.driver_id}
                            className="border-b border-slate-100"
                          >
                            <td className="py-3 pr-3 font-semibold text-slate-700">
                              {driver.driver_name}
                            </td>
                            <td>{driver.completed_trips}</td>
                            <td>{driver.delayed_trips}</td>
                            <td>{driver.total_passengers_carried}</td>
                            <td className="text-right font-semibold text-amber-600">
                              ★ {Number(driver.avg_rating || 0).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                        {!analyticsLoading && !analyticsDrivers.length && (
                          <tr>
                            <td
                              colSpan="5"
                              className="py-8 text-center text-slate-400"
                            >
                              Chưa có dữ liệu tài xế.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-400">
                Lưu ý: Bộ lọc thời gian áp dụng cho biểu đồ doanh thu. Các thẻ
                tổng quan và bảng hiệu suất hiển thị số liệu tổng hợp hiện có
                trong Analytic Service.
              </p>
            </section>
          )}

          {active === "reviews" && (
            <section className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Tổng lượt đánh giá
                  </p>
                  <p className="mt-2 text-2xl font-black text-slate-900">
                    {reviewsStats.total || reviews.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Điểm trung bình
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <p className="text-2xl font-black text-slate-900">
                      {Number(reviewsStats.average || 0).toFixed(1)}
                    </p>
                    <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Đánh giá 1–2 sao
                  </p>
                  <p className="mt-2 text-2xl font-black text-rose-600">
                    {Number(reviewsStats.distribution?.["1"] || 0) +
                      Number(reviewsStats.distribution?.["2"] || 0)}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[#DAE5C7] bg-[#F8FAFC] p-5 shadow-[0_8px_24px_rgba(39,48,43,0.04)]">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">Phân bố đánh giá</h3>
                  <span className="text-xs text-slate-500">
                    Tổng hợp toàn bộ đánh giá
                  </span>
                </div>
                <div className="space-y-3">
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = Number(
                      reviewsStats.distribution?.[String(star)] || 0,
                    );
                    const total = Number(reviewsStats.total || 0);
                    const percent = total > 0 ? (count / total) * 100 : 0;
                    return (
                      <div
                        key={star}
                        className="flex items-center gap-3 text-sm"
                      >
                        <span className="w-12 shrink-0 font-semibold text-slate-600">
                          {star} sao
                        </span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-amber-400 transition-all"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                        <span className="w-10 text-right text-xs font-semibold tabular-nums text-slate-500">
                          {count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-600">
                    Lọc theo sao:
                  </span>
                  {[
                    { value: "ALL", label: "Tất cả" },
                    { value: "5", label: "5 sao" },
                    { value: "4", label: "4 sao" },
                    { value: "3", label: "3 sao" },
                    { value: "2", label: "2 sao" },
                    { value: "1", label: "1 sao" },
                  ].map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => {
                        setReviewRatingFilter(item.value);
                        setReviewPage(1);
                      }}
                      className={`rounded-lg px-3 py-2 text-xs font-bold ${reviewRatingFilter === item.value ? "bg-[#B1D99A] text-[#601800]" : "border border-slate-200 bg-white text-slate-600 hover:border-[#DAE5C7]"}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setReviewRefresh((value) => value + 1)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:border-[#DAE5C7] hover:text-[#601800]"
                >
                  Làm mới
                </button>
              </div>

              <TableWrap>
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      {[
                        "Thời gian",
                        "Khách hàng",
                        "Chuyến xe",
                        "Đánh giá",
                        "Nhận xét",
                      ].map((heading) => (
                        <th key={heading} className="px-4 py-4 font-bold">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {reviewsLoading ? (
                      <tr>
                        <td
                          colSpan="5"
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          Đang tải đánh giá...
                        </td>
                      </tr>
                    ) : reviewsError ? (
                      <tr>
                        <td
                          colSpan="5"
                          className="px-5 py-10 text-center text-rose-500"
                        >
                          {reviewsError}
                        </td>
                      </tr>
                    ) : filteredReviews.length === 0 ? (
                      <tr>
                        <td
                          colSpan="5"
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          Chưa có đánh giá phù hợp.
                        </td>
                      </tr>
                    ) : (
                      filteredReviews.map((item) => (
                        <tr
                          key={item.id}
                          className="border-t border-slate-100 align-top"
                        >
                          <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-500">
                            {item.created_at
                              ? new Date(item.created_at).toLocaleString(
                                  "vi-VN",
                                )
                              : "—"}
                          </td>
                          <td className="px-4 py-4 font-semibold text-slate-800">
                            {item.customer_name || "Khách hàng"}
                            <p className="text-xs font-normal text-slate-500">
                              ID: {item.user_id ?? "—"}
                            </p>
                          </td>
                          <td className="px-4 py-4 text-slate-600">
                            {item.route_name || `Chuyến #${item.trip_id}`}
                          </td>
                          <td className="whitespace-nowrap px-4 py-4">
                            <span className="inline-flex items-center gap-1 font-bold text-amber-600">
                              {Number(item.rating) || 0}/5{" "}
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            </span>
                          </td>
                          <td className="max-w-lg px-4 py-4 text-slate-600">
                            {item.comment || (
                              <span className="italic text-slate-400">
                                Không có nhận xét
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </TableWrap>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                <p className="text-sm text-slate-500">
                  {reviewPagination.total > 0
                    ? `Hiển thị ${(reviewPagination.page - 1) * reviewPagination.limit + 1}–${Math.min(reviewPagination.page * reviewPagination.limit, reviewPagination.total)} trong ${reviewPagination.total} đánh giá`
                    : "Không có đánh giá phù hợp"}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={reviewPage <= 1 || reviewsLoading}
                    onClick={() =>
                      setReviewPage((page) => Math.max(1, page - 1))
                    }
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:border-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Trang trước
                  </button>
                  <span className="min-w-20 text-center text-xs font-semibold text-slate-600">
                    {reviewPagination.page || reviewPage} /{" "}
                    {Math.max(1, reviewPagination.total_pages || 1)}
                  </span>
                  <button
                    type="button"
                    disabled={
                      reviewPage >= (reviewPagination.total_pages || 1) ||
                      reviewsLoading
                    }
                    onClick={() => setReviewPage((page) => page + 1)}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:border-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Trang sau
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* QUẢN LÝ TUYẾN, ĐIỂM DỪNG, XE VÀ CHUYẾN */}
          {active === "operations" && <AdminOperationsPanel token={authToken} />}

          {/* QUẢN LÝ LỊCH CHẠY ĐỊNH KỲ */}
          {active === "schedules" && <AdminSchedulePanel token={authToken} trips={trips} users={users} buses={buses} searchQuery={search} />}

          {/* QUẢN LÝ VOUCHER */}
          {active === "vouchers" && (
            <section className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  ["Tổng voucher", voucherSummary.total, "text-slate-900"],
                  ["Đang hoạt động", voucherSummary.active, "text-emerald-600"],
                  ["Đã hết hạn", voucherSummary.expired, "text-amber-600"],
                  ["Đã hết lượt", voucherSummary.exhausted, "text-rose-600"],
                ].map(([label, value, tone]) => (
                  <div
                    key={label}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <p className="text-sm font-medium text-slate-500">
                      {label}
                    </p>
                    <p className={`mt-2 text-2xl font-black ${tone}`}>
                      {vouchersLoading ? "…" : (value ?? 0)}
                    </p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {[
                    ["ALL", "Tất cả"],
                    ["ACTIVE", "Đang hoạt động"],
                    ["UPCOMING", "Sắp diễn ra"],
                    ["EXPIRED", "Hết hạn"],
                    ["EXHAUSTED", "Hết lượt"],
                    ["INACTIVE", "Đã tắt"],
                  ].map(([v, l]) => (
                    <button
                      key={v}
                      onClick={() => setVoucherStatusFilter(v)}
                      className={`rounded-lg px-3 py-2 text-xs font-bold ${voucherStatusFilter === v ? "bg-[#B1D99A] text-[#601800]" : "border border-slate-200 bg-white text-slate-600"}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setVoucherRefresh((v) => v + 1)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600"
                  >
                    Làm mới
                  </button>
                  <button
                    onClick={() => {
                      setEditingVoucherId(null);
                      setVoucherForm({
                        code: "", title: "", description: "", discount_type: "PERCENT",
                        discount_value: "10", max_discount_amount: "", min_order_amount: "0",
                        route_filter: "", usage_limit: "100", per_user_limit: "1",
                        start_date: "", end_date: "",
                      });
                      setVoucherFormError("");
                      setVoucherRouteSearch("");
                      setShowVoucherRouteOptions(false);
                      setShowCreateVoucher(true);
                    }}
                    className="rounded-lg bg-[#B1D99A] px-4 py-2 text-xs font-bold text-[#601800] hover:bg-[#054241] hover:text-white"
                  >
                    + Tạo voucher
                  </button>
                </div>
              </div>
              {vouchersError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                  {vouchersError}
                </div>
              )}
              <TableWrap>
                <table className="w-full min-w-[1100px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      {[
                        "Mã voucher",
                        "Chương trình",
                        "Mức giảm",
                        "Điều kiện",
                        "Lượt dùng",
                        "Thời hạn",
                        "Trạng thái",
                        "Thao tác",
                      ].map((h) => (
                        <th key={h} className="px-4 py-4 font-bold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {vouchersLoading ? (
                      <tr>
                        <td
                          colSpan="8"
                          className="p-10 text-center text-slate-400"
                        >
                          Đang tải voucher...
                        </td>
                      </tr>
                    ) : vouchers.filter((v) => {
                        const now = Date.now(),
                          start = new Date(v.start_date).getTime(),
                          end = new Date(v.end_date).getTime();
                        const status = !v.is_active
                          ? "INACTIVE"
                          : now < start
                            ? "UPCOMING"
                            : now > end
                              ? "EXPIRED"
                              : Number(v.used_count) >= Number(v.usage_limit)
                                ? "EXHAUSTED"
                                : "ACTIVE";
                        return (
                          (voucherStatusFilter === "ALL" ||
                            voucherStatusFilter === status) &&
                          [v.code, v.title, v.description, v.route_filter]
                            .join(" ")
                            .toLowerCase()
                            .includes(search)
                        );
                      }).length === 0 ? (
                      <tr>
                        <td
                          colSpan="8"
                          className="p-10 text-center text-slate-400"
                        >
                          Chưa có voucher phù hợp.
                        </td>
                      </tr>
                    ) : (
                      vouchers
                        .filter((v) => {
                          const now = Date.now(),
                            start = new Date(v.start_date).getTime(),
                            end = new Date(v.end_date).getTime();
                          const status = !v.is_active
                            ? "INACTIVE"
                            : now < start
                              ? "UPCOMING"
                              : now > end
                                ? "EXPIRED"
                                : Number(v.used_count) >= Number(v.usage_limit)
                                  ? "EXHAUSTED"
                                  : "ACTIVE";
                          return (
                            (voucherStatusFilter === "ALL" ||
                              voucherStatusFilter === status) &&
                            [v.code, v.title, v.description, v.route_filter]
                              .join(" ")
                              .toLowerCase()
                              .includes(search)
                          );
                        })
                        .map((v) => {
                          const now = Date.now(),
                            start = new Date(v.start_date).getTime(),
                            end = new Date(v.end_date).getTime();
                          const status = !v.is_active
                            ? "INACTIVE"
                            : now < start
                              ? "UPCOMING"
                              : now > end
                                ? "EXPIRED"
                                : Number(v.used_count) >= Number(v.usage_limit)
                                  ? "EXHAUSTED"
                                  : "ACTIVE";
                          const labels = {
                            ACTIVE: "Đang hoạt động",
                            UPCOMING: "Sắp diễn ra",
                            EXPIRED: "Hết hạn",
                            EXHAUSTED: "Hết lượt",
                            INACTIVE: "Đã vô hiệu hóa",
                          };
                          return (
                            <tr
                              key={v.id}
                              className="border-t border-slate-100"
                            >
                              <td className="px-4 py-4">
                                <p className="font-black text-emerald-700">
                                  {v.code}
                                </p>
                                <p className="text-xs text-slate-400">
                                  #{v.id}
                                </p>
                              </td>
                              <td className="px-4 py-4">
                                <p className="font-semibold">{v.title}</p>
                                <p className="text-xs text-slate-500">
                                  {v.description || "—"}
                                </p>
                              </td>
                              <td className="px-4 py-4 font-semibold">
                                {v.discount_type === "PERCENT"
                                  ? `${Number(v.discount_value)}%`
                                  : `${money(v.discount_value)}`}{" "}
                                {v.max_discount_amount
                                  ? `(tối đa ${money(v.max_discount_amount)})`
                                  : ""}
                              </td>
                              <td className="px-4 py-4 text-xs text-slate-600">
                                Đơn từ {money(v.min_order_amount)}
                                <br />
                                {v.route_filter || "Mọi tuyến"}
                              </td>
                              <td className="px-4 py-4 tabular-nums">
                                {v.used_count}/{v.usage_limit}
                              </td>
                              <td className="whitespace-nowrap px-4 py-4 text-xs text-slate-600">
                                {new Date(v.start_date).toLocaleDateString(
                                  "vi-VN",
                                )}{" "}
                                –{" "}
                                {new Date(v.end_date).toLocaleDateString(
                                  "vi-VN",
                                )}
                              </td>
                              <td className="px-4 py-4">
                                <span
                                  className={`rounded-full px-2.5 py-1 text-xs font-bold ${status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : status === "INACTIVE" || status === "EXPIRED" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700"}`}
                                >
                                  {labels[status]}
                                </span>
                              </td>
                              <td className="px-4 py-4">
                                <div className="flex flex-col items-start gap-2">
                                  <button
                                    type="button"
                                    onClick={() => editVoucher(v)}
                                    className="text-xs font-bold text-emerald-700 hover:underline"
                                  >
                                    Sửa
                                  </button>
                                  {v.is_active && (
                                    <button
                                      disabled={deactivatingVoucherId === v.id}
                                      onClick={() => deactivateVoucher(v)}
                                      className="text-xs font-bold text-rose-600 disabled:opacity-50"
                                    >
                                      {deactivatingVoucherId === v.id ? "Đang xử lý…" : "Vô hiệu hóa"}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </TableWrap>
              {showCreateVoucher && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
                  <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
                    <div className="mb-5 flex items-center justify-between">
                      <h3 className="text-lg font-black">{editingVoucherId !== null ? "Chỉnh sửa voucher" : "Tạo voucher mới"}</h3>
                      <button
                        onClick={() => {
                          setShowCreateVoucher(false);
                          setEditingVoucherId(null);
                          setShowVoucherRouteOptions(false);
                        }}
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>
                    <form
                      onSubmit={saveVoucher}
                      className="grid gap-4 sm:grid-cols-2"
                    >
                      {[
                        ["Mã voucher", "code", "text"],
                        ["Tên chương trình", "title", "text"],
                        ["Mô tả", "description", "text"],
                        [
                          "Tuyến áp dụng (để trống = tất cả)",
                          "route_filter",
                          "text",
                        ],
                      ].map(([label, key, type]) => (
                        <label
                          key={key}
                          className={`space-y-1 text-sm font-semibold text-slate-600 ${key === "route_filter" ? "relative" : ""}`}
                        >
                          {key === "route_filter"
                            ? "Tuyến áp dụng (để trống = tất cả)"
                            : label}
                          {key === "route_filter" ? (
                            <>
                              <div className="relative">
                                <input
                                  type="text"
                                  autoComplete="off"
                                  placeholder="Tìm tuyến, ví dụ: Hà Nội hoặc Sa Pa"
                                  value={voucherRouteSearch}
                                  onFocus={() =>
                                    setShowVoucherRouteOptions(true)
                                  }
                                  onChange={(e) => {
                                    setVoucherRouteSearch(e.target.value);
                                    setVoucherForm((f) => ({
                                      ...f,
                                      route_filter: "",
                                    }));
                                    setShowVoucherRouteOptions(true);
                                    setVoucherFormError("");
                                  }}
                                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 pr-10 font-normal outline-none focus:border-emerald-500"
                                />
                                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                              </div>
                              {showVoucherRouteOptions && (
                                <div className="absolute left-0 right-0 top-full z-[60] mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVoucherForm((f) => ({
                                        ...f,
                                        route_filter: "",
                                      }));
                                      setVoucherRouteSearch("");
                                      setShowVoucherRouteOptions(false);
                                    }}
                                    className="w-full px-3 py-2.5 text-left text-sm font-semibold text-[#601800] hover:bg-[#DAE5C7]"
                                  >
                                    Tất cả tuyến xe
                                  </button>
                                  <div className="border-t border-slate-100" />
                                  {tripsLoading ? (
                                    <p className="px-3 py-3 text-xs font-normal text-slate-400">
                                      Đang tải danh sách tuyến...
                                    </p>
                                  ) : filteredVoucherRoutes.length > 0 ? (
                                    filteredVoucherRoutes.map((route) => (
                                      <button
                                        type="button"
                                        key={route}
                                        onClick={() => {
                                          setVoucherForm((f) => ({
                                            ...f,
                                            route_filter: route,
                                          }));
                                          setVoucherRouteSearch(route);
                                          setShowVoucherRouteOptions(false);
                                          setVoucherFormError("");
                                        }}
                                        className={`w-full px-3 py-2.5 text-left text-sm font-normal hover:bg-[#DAE5C7] ${voucherForm.route_filter === route ? "bg-[#DAE5C7] font-semibold text-[#601800]" : "text-slate-700"}`}
                                      >
                                        {route}
                                      </button>
                                    ))
                                  ) : (
                                    <p className="px-3 py-3 text-xs font-normal text-slate-400">
                                      {availableVoucherRoutes.length === 0
                                        ? "Chưa có tuyến trong dữ liệu chuyến xe."
                                        : "Không tìm thấy tuyến phù hợp."}
                                    </p>
                                  )}
                                </div>
                              )}
                              <p className="text-[11px] font-normal text-slate-400">
                                {voucherForm.route_filter
                                  ? `Đã chọn: ${voucherForm.route_filter}`
                                  : "Không chọn tuyến để áp dụng cho tất cả tuyến xe."}
                              </p>
                            </>
                          ) : (
                            <input
                              required={key === "code" || key === "title"}
                              value={voucherForm[key]}
                              onChange={(e) =>
                                setVoucherForm((f) => ({
                                  ...f,
                                  [key]: e.target.value,
                                }))
                              }
                              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-emerald-500"
                            />
                          )}
                        </label>
                      ))}
                      <label className="space-y-1 text-sm font-semibold text-slate-600">
                        Loại giảm giá
                        <select
                          value={voucherForm.discount_type}
                          onChange={(e) =>
                            setVoucherForm((f) => ({
                              ...f,
                              discount_type: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        >
                          <option value="PERCENT">Phần trăm (%)</option>
                          <option value="FIXED">Số tiền cố định (đ)</option>
                        </select>
                      </label>
                      {[
                        ["Giá trị giảm", "discount_value", 1],
                        ["Giảm tối đa (đ)", "max_discount_amount", 0],
                        ["Đơn tối thiểu (đ)", "min_order_amount", 0],
                        ["Giới hạn lượt dùng toàn hệ thống", "usage_limit", 1],
                        [
                          "Số lần tối đa mỗi khách (0 = không giới hạn)",
                          "per_user_limit",
                          0,
                        ],
                      ].map(([label, key, min]) => (
                        <label
                          key={key}
                          className="space-y-1 text-sm font-semibold text-slate-600"
                        >
                          {label}
                          <input
                            type="number"
                            min={min}
                            required={
                              key === "discount_value" || key === "usage_limit"
                            }
                            value={voucherForm[key]}
                            onChange={(e) =>
                              setVoucherForm((f) => ({
                                ...f,
                                [key]: e.target.value,
                              }))
                            }
                            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal"
                          />
                        </label>
                      ))}
                      <label className="space-y-1 text-sm font-semibold text-slate-600">
                        Bắt đầu
                        <input
                          type="datetime-local"
                          required
                          value={voucherForm.start_date}
                          onChange={(e) =>
                            setVoucherForm((f) => ({
                              ...f,
                              start_date: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        />
                      </label>
                      <label className="space-y-1 text-sm font-semibold text-slate-600">
                        Kết thúc
                        <input
                          type="datetime-local"
                          required
                          value={voucherForm.end_date}
                          onChange={(e) =>
                            setVoucherForm((f) => ({
                              ...f,
                              end_date: e.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-slate-200 px-3 py-2.5"
                        />
                      </label>
                      {voucherFormError && (
                        <p className="sm:col-span-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
                          {voucherFormError}
                        </p>
                      )}
                      <div className="flex justify-end gap-2 sm:col-span-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowCreateVoucher(false);
                            setEditingVoucherId(null);
                            setShowVoucherRouteOptions(false);
                          }}
                          className="rounded-xl border px-4 py-2.5 text-sm font-bold"
                        >
                          Hủy
                        </button>
                        <button
                          disabled={creatingVoucher}
                          className="rounded-xl bg-[#B1D99A] px-4 py-2.5 text-sm font-bold text-[#601800] hover:bg-[#054241] hover:text-white disabled:opacity-50"
                        >
                          {creatingVoucher ? "Đang lưu…" : editingVoucherId !== null ? "Lưu thay đổi" : "Tạo voucher"}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* QUẢN LÝ XE */}
          {active === "buses" && (
            <div className="space-y-5">
              {/* Thống kê nhanh */}
              <div className="grid gap-4 sm:grid-cols-3">
                <StatCard
                  title="Tổng số xe"
                  value={busesLoading ? "..." : buses.length}
                  note="Xe trong hệ thống"
                />

                <StatCard
                  title="Đang hoạt động"
                  value={
                    busesLoading
                      ? "..."
                      : buses.filter((b) => b.status === "ACTIVE").length
                  }
                  note="Sẵn sàng phục vụ"
                  icon={CircleCheck}
                  tone="blue"
                />

                <StatCard
                  title="Đang bảo trì"
                  value={
                    busesLoading
                      ? "..."
                      : buses.filter((b) => b.status === "MAINTENANCE").length
                  }
                  note="Tạm ngừng hoạt động"
                  icon={MapPinned}
                  tone="amber"
                />
              </div>

              <TableWrap>
                <table className="w-full min-w-[950px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      {[
                        "Biển số xe",
                        "Loại xe",
                        "Số tầng",
                        "Số chỗ",
                        "Số chuyến",
                        "Trạng thái",
                        "Thao tác",
                      ].map((h) => (
                        <th key={h} className="px-5 py-4 font-bold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {busesLoading ? (
                      <tr>
                        <td
                          colSpan="7"
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          Đang tải danh sách xe...
                        </td>
                      </tr>
                    ) : busesError ? (
                      <tr>
                        <td
                          colSpan="7"
                          className="px-5 py-10 text-center text-rose-500"
                        >
                          {busesError}
                        </td>
                      </tr>
                    ) : filteredBuses.length === 0 ? (
                      <tr>
                        <td
                          colSpan="7"
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          Không tìm thấy xe phù hợp.
                        </td>
                      </tr>
                    ) : (
                      filteredBuses.map((b) => (
                        <tr key={b.id} className="border-t border-slate-100">
                          <td className="px-5 py-4 font-bold text-slate-900">
                            {b.plate}
                          </td>

                          <td className="px-5 py-4">
                            {{
                              SEAT: "Ghế ngồi",
                              SLEEPER: "Giường nằm",
                              LIMOUSINE: "Limousine",
                            }[b.type] || b.type}
                          </td>

                          <td className="px-5 py-4">{b.floorCount} tầng</td>

                          <td className="px-5 py-4">{b.seats} chỗ</td>

                          <td className="px-5 py-4">{b.totalTrips} chuyến</td>

                          <td className="px-5 py-4">
                            <StatusBadge value={b.status} />
                          </td>

                          <td className="px-5 py-4">
                            <select
                              value={b.status}
                              disabled={updatingBusId === b.id}
                              onChange={(e) => updateBus(b.id, e.target.value)}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs disabled:cursor-wait disabled:opacity-50"
                            >
                              <option value="ACTIVE">Hoạt động</option>
                              <option value="MAINTENANCE">Bảo trì</option>
                            </select>

                            {updatingBusId === b.id && (
                              <p className="mt-1 text-xs text-slate-400">
                                Đang cập nhật...
                              </p>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </TableWrap>
            </div>
          )}

          <p className="mt-5 text-xs text-slate-400"></p>
        </main>
      </div>
    </div>
  );
}
