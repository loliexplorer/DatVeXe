import React, { useState, useEffect } from "react";
import AdminDashboard from "./pages/admin/AdminDashboard";
// Services API
import { getToken, clearToken, getProfileApi } from "./services/userApi";
import { localDateFromToday, toLocalDateString } from "./utils/date";
import {
  searchTripsApi,
  getTripDetailApi,
  getTripSeatsApi,
  getTripReviewsApi,
  addTripReviewApi,
  getMyBookingsApi,
  cancelBookingApi,
  sendRefundEmailApi,
} from "./services/busApi";

// Tên loại xe (khớp với trip-service searchTrips)
const BUS_TYPE_LABELS = {
  SLEEPER: "Xe Giường nằm 20 chỗ",
  LIMOUSINE: "Limousine 12 chỗ cao cấp",
  SEAT: "Xe Ghế ngồi tiêu chuẩn",
};
// Components dùng chung
import Navbar from "./components/common/Navbar";
import AuthModal from "./components/common/AuthModal";
import UserProfileModal from "./components/common/UserProfileModal";

// Components luồng Khách hàng
import SearchBar from "./components/customer/SearchBar";
import TripCard from "./components/customer/TripCard";
import CheckoutModal from "./components/customer/CheckoutModal";
import TicketSuccess from "./components/customer/TicketSuccess";
import MyTicketsModal from "./components/customer/MyTicketsModal";
import TripTrackingModal from "./components/customer/TripTrackingModal";
import TripReviewsModal from "./components/customer/TripReviewsModal";

import { ROUTE_IMAGES } from "./data/mockData";
import {
  QrCode,
  MapPinned,
  Gift,
  ArrowRight,
  Filter,
  ArrowUpDown,
  Sun,
  Moon,
  Clock4,
} from "lucide-react";


// Chuẩn hóa dữ liệu chuyến vì API tìm kiếm trả camelCase, còn API chi tiết
// /trips/:id trả các cột SQL dạng snake_case.
const firstDefined = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== "");

const formatTripTime = (value) => {
  if (!value) return "--:--";
  const text = String(value);
  // Giá trị đã là HH:mm hoặc HH:mm:ss.
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(text)) return text.slice(0, 5);
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? text
    : date.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
};

const formatTripDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString("vi-VN");
};

// Đơn đã hủy: chỉ báo hoàn tiền khi payment-service đã hoàn thật
const cancelledStatusText = (paymentStatus) => {
  if (paymentStatus === "REFUNDED") return "Đã hủy & Hoàn tiền";
  if (paymentStatus === "SUCCESS") return "Đã hủy - Chưa hoàn tiền";
  return "Đã hủy";
};

const normalizeBookedTrip = (trip, booking) => {
  if (!trip) return null;

  const departureFull = firstDefined(
    trip.departureFull, trip.departure_full, trip.departure_time
  );
  const arrivalFull = firstDefined(
    trip.arrivalFull, trip.arrival_full, trip.arrival_time
  );
  const busType = String(firstDefined(trip.busType, trip.bus_type, "")).toUpperCase();
  const busTypeName = firstDefined(
    trip.busTypeName,
    trip.bus_type_name,
    busType === "SEAT" ? "Xe ghế ngồi" :
      busType === "LIMOUSINE" ? "Xe Limousine" :
        busType === "SLEEPER" ? "Xe giường nằm" : "Xe khách"
  );
  const busName = firstDefined(
    trip.busName, trip.bus_name,
    busType === "LIMOUSINE" ? "GreenC Limousine" : "GreenC Express"
  );
  const originStation = firstDefined(
    trip.originStation, trip.origin_station, trip.origin_station_name
  );
  const originCity = firstDefined(trip.originCity, trip.origin_city);
  const destinationStation = firstDefined(
    trip.destStation, trip.destinationStation, trip.dest_station,
    trip.destination_station, trip.destination_station_name
  );
  const destinationCity = firstDefined(
    trip.destinationCity, trip.destination_city, trip.dest_city
  );

  return {
    ...trip,
    busName,
    busTypeName,
    plateNumber: firstDefined(trip.plateNumber, trip.plate_number, ""),
    originStation,
    originCity,
    destStation: destinationStation,
    destinationCity,
    departureFull,
    arrivalFull,
    departureTime: formatTripTime(firstDefined(
      trip.departureTime, trip.departure_time, departureFull
    )),
    arrivalTime: formatTripTime(firstDefined(
      trip.arrivalTime, trip.arrival_time, arrivalFull
    )),
    departureDate: formatTripDate(departureFull) ||
      formatTripDate(booking?.created_at),
    arrivalDate: formatTripDate(arrivalFull),
  };
};

// Gom các chuyến đang mở bán thành tối đa 3 tuyến nhiều chuyến nhất cho mục "Tuyến Đường Phổ Biến"
const buildPopularRoutes = (trips) => {
  const byRoute = new Map();
  for (const trip of trips) {
    if (!trip.originCity || !trip.destinationCity) continue;
    const key = `${trip.originCity}|${trip.destinationCity}`;
    const route = byRoute.get(key) || {
      id: key,
      origin: trip.originCity,
      destination: trip.destinationCity,
      price: trip.price,
      firstDeparture: trip.departureFull,
      tripsCount: 0,
    };
    route.tripsCount += 1;
    route.price = Math.min(route.price, trip.price);
    if (new Date(trip.departureFull) < new Date(route.firstDeparture)) {
      route.firstDeparture = trip.departureFull;
    }
    byRoute.set(key, route);
  }
  return [...byRoute.values()]
    .sort((a, b) => b.tripsCount - a.tripsCount)
    .slice(0, 3)
    .map((route, index) => ({
      ...route,
      image: ROUTE_IMAGES[index],
      // Mở đúng ngày có chuyến gần nhất để bấm vào luôn thấy chuyến
      departDate: toLocalDateString(new Date(route.firstDeparture)),
    }));
};

export default function App() {
  // Trạng thái tài khoản người dùng đăng nhập (Khởi tạo null, tự động khôi phục từ JWT Token nếu có)
  const [currentUser, setCurrentUser] = useState(null);
  const [isAdminView, setIsAdminView] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    getProfileApi()
      .then((user) => setCurrentUser(user))
      .catch(() => clearToken());
  }, []);

  // Trạng thái các Modal
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isMyTicketsOpen, setIsMyTicketsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [trackingTicket, setTrackingTicket] = useState(null);

  // Trạng thái tìm kiếm
  const [searchParams, setSearchParams] = useState({
    origin: "Hà Nội",
    destination: "Sa Pa",
    departDate: localDateFromToday(1),
  });

  const [hasSearched, setHasSearched] = useState(false);
  const [filterBusType, setFilterBusType] = useState("ALL");
  const [timeFilter, setTimeFilter] = useState("ALL"); // "ALL" | "MORNING" | "AFTERNOON"
  const [sortBy, setSortBy] = useState("DEFAULT"); // "DEFAULT" | "PRICE_ASC" | "PRICE_DESC" | "TIME_ASC" | "RATING_DESC"

  // Modal Đánh giá chuyến xe
  const [reviewTrip, setReviewTrip] = useState(null);
  const [reviewsMap, setReviewsMap] = useState({});

  // Trạng thái chuyến đang mở sơ đồ ghế & ghế đã chọn
  const [expandedTripId, setExpandedTripId] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);

  // Danh sách chuyến xe thực tế từ trip-service
  const [trips, setTrips] = useState([]);
  const [isLoadingTrips, setIsLoadingTrips] = useState(false);
  const [popularRoutes, setPopularRoutes] = useState([]);

  // Danh sách tất cả vé của người dùng từ booking-service
  const [userTickets, setUserTickets] = useState([]);

  // Helper tải danh sách chuyến xe từ trip-service
  const loadTrips = async (params = {}) => {
    setIsLoadingTrips(true);
    try {
      const list = await searchTripsApi(params);
      setTrips(list);
      return list;
    } catch (err) {
      console.error("Lỗi tải chuyến xe:", err);
      return [];
    } finally {
      setIsLoadingTrips(false);
    }
  };

  // Helper tải danh sách vé của người dùng từ booking-service
  // Lấy chi tiết chuyến theo trip_id của từng đơn (KHÔNG phụ thuộc kết quả tìm kiếm đang hiển thị)
  const loadMyBookings = async () => {
    if (!getToken()) {
      setUserTickets([]);
      return;
    }
    try {
      const bookings = await getMyBookingsApi();
      // Ưu tiên lấy thông tin chuyến đang có trong `trips`, phần còn lại tải theo trip_id duy nhất (kể cả chuyến đã qua)
      const tripById = new Map(trips.map((t) => [String(t.id), t]));
      const missingTripIds = [...new Set(bookings.map((b) => b.trip_id))]
        .filter((id) => !tripById.has(String(id)));
      if (missingTripIds.length > 0) {
        const fetchedDetails = await Promise.all(
          missingTripIds.map((id) => getTripDetailApi(id).catch(() => null)),
        );
        missingTripIds.forEach((id, idx) => {
          if (fetchedDetails[idx]) tripById.set(String(id), fetchedDetails[idx]);
        });
      }

      const mapped = bookings.map((b) => {
        const matchedTrip = tripById.get(String(b.trip_id)) || null;
        const seats = (b.tickets || []).map((tk) => tk.seat_code);
        const firstQr = b.tickets?.[0]?.qr_code || `QR-${b.booking_code}`;
        const normalizedTrip = normalizeBookedTrip(matchedTrip, b);
        const originStation = normalizedTrip?.originStation;
        const originCity = normalizedTrip?.originCity;
        const destinationStation = normalizedTrip?.destStation;
        const destinationCity = normalizedTrip?.destinationCity;
        const tripLabel = normalizedTrip
          ? `${normalizedTrip.busName} (${normalizedTrip.busTypeName})`
          : `Chuyến xe #${b.trip_id}`;

        return {
          id: b.id,
          bookingCode: b.booking_code,
          tripId: b.trip_id,
          tripName: tripLabel,
          plateNumber: normalizedTrip?.plateNumber || "Đang cập nhật",
          origin: [originCity, originStation].filter(Boolean).join(" (") +
            (originCity && originStation ? ")" : "") || "Bến xe đi",
          destination: [destinationCity, destinationStation].filter(Boolean).join(" (") +
            (destinationCity && destinationStation ? ")" : "") || "Bến xe đến",
          departureTime: normalizedTrip?.departureTime || "--:--",
          arrivalTime: normalizedTrip?.arrivalTime || "--:--",
          departureFull: normalizedTrip?.departureFull || null,
          arrivalFull: normalizedTrip?.arrivalFull || null,
          departureDate: normalizedTrip?.departureDate ||
            formatTripDate(b.created_at),
          arrivalDate: normalizedTrip?.arrivalDate || "",
          originStationName: originStation || "",
          originCity: originCity || "",
          destinationStationName: destinationStation || "",
          destinationCity: destinationCity || "",
          seats,
          ticketsDetail: b.tickets || [],
          totalPrice: Number(b.total_amount || 0),
          status: b.status,
          statusText:
            b.status === "CANCELLED"
              ? cancelledStatusText(b.payment_status)
              : b.status === "PENDING"
                ? "Chờ thanh toán"
                : "Đã thanh toán",
          refundableUntil: b.refundable_until || null,
          pointsAwarded: Boolean(b.points_awarded),
          // Trạng thái chuyến lấy từ booking-service (luôn mới nhất), dự phòng từ dữ liệu chuyến đã tải
          tripStatus: String(b.trip_status || normalizedTrip?.status || "").toUpperCase(),
          pickupPoint: originStation || "Tại bến xe",
          qrCodeData: firstQr,
          customerEmail: b.customer_email,
          customerName: b.customer_name,
        };
      });
      setUserTickets(mapped);
    } catch (err) {
      console.error("Lỗi tải vé của tôi:", err);
    }
  };

  useEffect(() => {
    loadTrips().then((list) => setPopularRoutes(buildPopularRoutes(list)));
  }, []);

  useEffect(() => {
    if (currentUser) {
      loadMyBookings();
    } else {
      setUserTickets([]);
    }
  }, [currentUser]);

  // Trạng thái thanh toán & vé đã đặt
  const [activeCheckoutTrip, setActiveCheckoutTrip] = useState(null);
  const [completedOrder, setCompletedOrder] = useState(null);
  const [isNewBooking, setIsNewBooking] = useState(false);

  // Xử lý tìm kiếm qua trip-service
  const handleSearch = async (params) => {
    setSearchParams(params);
    setHasSearched(true);
    setExpandedTripId(null);
    setSelectedSeats([]);
    await loadTrips({
      origin: params.origin,
      destination: params.destination,
      departDate: params.departDate,
    });
    setTimeout(() => {
      document
        .getElementById("search-results")
        ?.scrollIntoView({ behavior: "smooth" });
    }, 100);
  };

  const handleSelectPopularRoute = (route) => {
    handleSearch({
      origin: route.origin,
      destination: route.destination,
      departDate: route.departDate,
    });
  };

  const handleToggleExpand = async (tripId) => {
    if (expandedTripId === tripId) {
      setExpandedTripId(null);
      setSelectedSeats([]);
    } else {
      setExpandedTripId(tripId);
      setSelectedSeats([]);
      try {
        const seatData = await getTripSeatsApi(tripId);
        if (seatData && Array.isArray(seatData.seats)) {
          const freshBooked = seatData.seats
            .filter((s) => s.is_booked)
            .map((s) => s.seat_code);
          setTrips((prev) =>
            prev.map((t) =>
              t.id === tripId
                ? {
                    ...t,
                    bookedSeats: freshBooked,
                    availableSeats: seatData.total_seats - freshBooked.length,
                  }
                : t,
            ),
          );
        }
      } catch (err) {
        console.error("Lỗi tải sơ đồ ghế:", err);
      }
    }
  };

  const handleToggleSeat = (seatCode) => {
    if (selectedSeats.includes(seatCode)) {
      setSelectedSeats((prev) => prev.filter((s) => s !== seatCode));
    } else {
      setSelectedSeats((prev) => [...prev, seatCode]);
    }
  };

  // QUY TẮC: Bắt buộc đăng nhập tài khoản mới được tiếp tục đặt vé
  const handleProceedToCheckout = () => {
    const currentTrip = trips.find((t) => t.id === expandedTripId);
    if (!currentTrip || selectedSeats.length === 0) return;

    if (!currentUser) {
      alert(
        "Hệ thống yêu cầu bạn phải ĐĂNG KÝ hoặc ĐĂNG NHẬP tài khoản trước khi đặt vé!",
      );
      setIsAuthModalOpen(true);
      return;
    }

    setActiveCheckoutTrip(currentTrip);
  };

  const handlePaymentSuccess = async (orderData) => {
    await loadTrips();
    await loadMyBookings();

    // Chuyển sang màn hình hiển thị vé điện tử vừa đặt
    setActiveCheckoutTrip(null);
    setIsNewBooking(true);
    setCompletedOrder(orderData);
    setSelectedSeats([]);
  };

  const handleReset = () => {
    setHasSearched(false);
    setExpandedTripId(null);
    setSelectedSeats([]);
    setActiveCheckoutTrip(null);
    setCompletedOrder(null);
    setIsNewBooking(false);
    setFilterBusType("ALL");
    setTimeFilter("ALL");
    setSortBy("DEFAULT");
    loadTrips();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Chuẩn hóa danh sách đánh giá từ trip-service (API trả về customer_name)
  const formatReviews = (data) =>
    (data?.reviews || []).map((r) => ({
      id: r.id,
      userName:
        r.customer_name || r.customerName || r.user_name || "Hành khách GreenC",
      rating: r.rating,
      date: new Date(r.created_at).toLocaleDateString("vi-VN"),
      comment: r.comment,
    }));

  // Mở modal đánh giá và tải review thật từ trip-service
  const handleOpenReviews = async (trip) => {
    setReviewTrip(trip);
    try {
      const data = await getTripReviewsApi(trip.id);
      const formatted = formatReviews(data);
      setReviewsMap((prev) => ({ ...prev, [trip.id]: formatted }));
    } catch (err) {
      console.error("Lỗi tải đánh giá:", err);
    }
  };

  // Thêm đánh giá mới cho chuyến xe qua trip-service
  const handleAddReview = async (tripId, { rating, comment }) => {
    await addTripReviewApi(tripId, { rating, comment });
    const data = await getTripReviewsApi(tripId);
    const formatted = formatReviews(data);
    setReviewsMap((prev) => ({ ...prev, [tripId]: formatted }));
    setTrips((prev) =>
      prev.map((t) =>
        t.id === tripId
          ? {
              ...t,
              rating: data.average_rating,
              reviewsCount: data.total_reviews,
            }
          : t,
      ),
    );
  };

  // Hủy vé xe & Hoàn tiền qua booking-service + notification-service
  const handleCancelTicket = async (ticketId) => {
    const targetTicket = userTickets.find((t) => t.id === ticketId);
    if (!targetTicket) return;

    try {
      const res = await cancelBookingApi(ticketId);
      const refundAmount = res.data?.refund_amount ?? targetTicket.totalPrice;
      // Hoàn tiền tự động thất bại: báo khách liên hệ hỗ trợ thay vì gửi email "đã hoàn tiền"
      if (res.data?.refund_error) {
        alert(res.message || "Đã hủy vé, nhưng chưa hoàn tiền tự động được. Vui lòng liên hệ hỗ trợ.");
      }
      // Chỉ gửi email hoàn tiền khi payment-service đã hoàn tiền thành công
      if (targetTicket.customerEmail && res.data?.payment_refunded) {
        sendRefundEmailApi({
          user_id: currentUser?.id || null,
          booking_code: targetTicket.bookingCode,
          customer_name:
            targetTicket.customerName || currentUser?.fullName || "Quý khách",
          customer_email: targetTicket.customerEmail,
          refund_amount: refundAmount,
          reason:
            targetTicket.tripStatus === "CANCELLED"
              ? "Nhà xe đã hủy chuyến, vé được hoàn tiền 100%"
              : "Khách hàng hủy vé trên hệ thống GreenC",
        }).catch(() => {});
      }
      await loadMyBookings();
      await loadTrips();
    } catch (err) {
      alert(err.message || "Không thể hủy vé lúc này!");
    }
  };

  // Lọc và Sắp xếp chuyến xe thông minh
  const filteredTrips = trips
    .filter((trip) => {
      // 1. Lọc loại xe
      if (filterBusType !== "ALL" && trip.busType !== filterBusType)
        return false;

      // 2. Lọc khung giờ khởi hành
      if (timeFilter === "MORNING") {
        const hour = parseInt(trip.departureTime.split(":")[0], 10);
        if (hour >= 12) return false;
      } else if (timeFilter === "AFTERNOON") {
        const hour = parseInt(trip.departureTime.split(":")[0], 10);
        if (hour < 12) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (sortBy === "PRICE_ASC") return a.price - b.price;
      if (sortBy === "PRICE_DESC") return b.price - a.price;
      if (sortBy === "TIME_ASC")
        return a.departureTime.localeCompare(b.departureTime);
      if (sortBy === "RATING_DESC") return (b.rating || 0) - (a.rating || 0);
      return 0; // Mặc định
    });

  // Admin dùng dashboard riêng, có thể chuyển qua lại với giao diện khách hàng
  if (currentUser?.role === "ADMIN" && isAdminView) {
    return (
      <AdminDashboard
        user={currentUser}
        token={getToken()}
        onSwitchToUserView={() => setIsAdminView(false)}
        onLogout={() => {
          clearToken();
          setCurrentUser(null);
          setUserTickets([]);
          setIsAdminView(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 font-sans text-slate-800">
      {/* 1. Navbar có Menu "Vé của tôi" và Nút Tài khoản */}
      <Navbar
        currentUser={currentUser}
        onReset={handleReset}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onOpenProfile={() => setIsProfileOpen(true)}
        onLogout={() => {
          clearToken();
          setCurrentUser(null);
          setUserTickets([]);
          setIsAdminView(true);
        }}
        onOpenMyTickets={() => {
          if (!currentUser) {
            alert("Vui lòng đăng nhập để xem danh sách vé của bạn!");
            setIsAuthModalOpen(true);
          } else {
            setIsMyTicketsOpen(true);
          }
        }}
        onOpenAdminMode={() => setIsAdminView(true)}
      />

      {/* 2. Màn hình hoàn tất đặt vé (E-Ticket) */}
      {completedOrder ? (
        <main className="flex-1">
          <TicketSuccess
            orderData={completedOrder}
            onReset={handleReset}
            onOpenTracking={(order) => setTrackingTicket(order)}
            isNewBooking={isNewBooking}
          />
        </main>
      ) : (
        <main className="flex-1">
          {/* Hero Section */}
          <section className="relative isolate text-white pt-16 pb-24 px-4 sm:px-6 lg:px-8 overflow-hidden">
            <div
              className="absolute inset-0 -z-10 bg-center bg-cover"
              style={{ backgroundImage: "url('/background.jpg')" }}
              aria-hidden="true"
            />
            <div
              className="absolute inset-0 -z-10 bg-[#054241]/45"
              aria-hidden="true"
            />
            <div className="max-w-4xl mx-auto text-center relative z-10">
              <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight text-white mb-4">
                <span className="block">Đặt vé xe tiện lợi cùng</span>
                <span className="block text-[#B1D99A]">GreenC</span>
              </h1>
              <p className="text-sm sm:text-base text-white/90 max-w-2xl mx-auto font-normal">
                Đăng nhập để đặt chỗ trực quan, tích điểm hội viên và quản lý vé
                điện tử QR code thông minh.
              </p>
            </div>
          </section>

          {/* Search Bar Widget */}
          <SearchBar
            onSearch={handleSearch}
            initialOrigin={searchParams.origin}
            initialDest={searchParams.destination}
          />

          {/* Danh sách chuyến hoặc Tuyến phổ biến */}
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
            {hasSearched ? (
              <div id="search-results" className="scroll-mt-20 animate-fadeIn">
                {/* Tiêu đề & Thông số tìm kiếm */}
                <div className="pb-5 mb-5 border-b border-slate-200">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2">
                        <span>{searchParams.origin}</span>
                        <span className="text-brand-600">➔</span>
                        <span>{searchParams.destination}</span>
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Ngày khởi hành:{" "}
                        <span className="font-bold text-slate-700">
                          {searchParams.departDate}
                        </span>{" "}
                        • Tìm thấy{" "}
                        <span className="font-bold text-brand-600">
                          {filteredTrips.length} chuyến
                        </span>{" "}
                        phù hợp
                      </p>
                    </div>

                    {/* Sắp xếp nhanh */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 font-semibold flex items-center gap-1 shrink-0">
                        <ArrowUpDown className="w-3.5 h-3.5" /> Sắp xếp:
                      </span>
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 bg-white outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 shadow-xs cursor-pointer"
                      >
                        <option value="DEFAULT">Đề xuất (Mặc định)</option>
                        <option value="PRICE_ASC">Giá: Thấp đến cao</option>
                        <option value="PRICE_DESC">Giá: Cao đến thấp</option>
                        <option value="TIME_ASC">
                          Giờ: Khởi hành sớm nhất
                        </option>
                        <option value="RATING_DESC">Đánh giá: Cao nhất</option>
                      </select>
                    </div>
                  </div>

                  {/* Thanh Bộ Lọc Nâng Cao */}
                  <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    {/* Lọc Khung Giờ Xuất Bến */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs text-slate-400 font-semibold flex items-center gap-1 mr-1">
                        <Clock4 className="w-3.5 h-3.5" /> Khung giờ:
                      </span>
                      <button
                        onClick={() => setTimeFilter("ALL")}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          timeFilter === "ALL"
                            ? "bg-slate-800 text-white"
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        Tất cả
                      </button>
                      <button
                        onClick={() => setTimeFilter("MORNING")}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                          timeFilter === "MORNING"
                            ? "bg-amber-600 text-white"
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <Sun className="w-3 h-3" /> Sáng (00:00 - 12:00)
                      </button>
                      <button
                        onClick={() => setTimeFilter("AFTERNOON")}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                          timeFilter === "AFTERNOON"
                            ? "bg-indigo-600 text-white"
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <Moon className="w-3 h-3" /> Chiều & Tối (12:00 - 24:00)
                      </button>
                    </div>

                    {/* Lọc Loại Xe */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs text-slate-400 font-semibold flex items-center gap-1 mr-1">
                        <Filter className="w-3.5 h-3.5" /> Loại xe:
                      </span>
                      <button
                        onClick={() => setFilterBusType("ALL")}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          filterBusType === "ALL"
                            ? "bg-brand-600 text-white shadow-xs"
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        Tất cả
                      </button>
                      <button
                        onClick={() => setFilterBusType("SLEEPER")}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          filterBusType === "SLEEPER"
                            ? "bg-brand-600 text-white shadow-xs"
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        Giường nằm (20 chỗ)
                      </button>
                      <button
                        onClick={() => setFilterBusType("LIMOUSINE")}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          filterBusType === "LIMOUSINE"
                            ? "bg-brand-600 text-white shadow-xs"
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        Limousine VIP (12 chỗ)
                      </button>
                    </div>
                  </div>
                </div>

                {/* Danh sách chuyến xe */}
                {filteredTrips.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
                    <Filter className="w-10 h-10 text-slate-300 mx-auto" />
                    <h3 className="font-bold text-slate-800 text-base">
                      Không tìm thấy chuyến xe phù hợp
                    </h3>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto">
                      Hiện không có chuyến xe nào khớp với điều kiện lọc của
                      bạn. Bạn hãy thử chọn lại khung giờ hoặc loại xe khác.
                    </p>
                    <button
                      onClick={() => {
                        setFilterBusType("ALL");
                        setTimeFilter("ALL");
                        setSortBy("DEFAULT");
                      }}
                      className="px-4 py-2 rounded-xl bg-brand-50 text-brand-700 border border-brand-200 font-bold text-xs hover:bg-brand-100 transition-all"
                    >
                      Đặt lại bộ lọc
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredTrips.map((trip) => (
                      <TripCard
                        key={trip.id}
                        trip={trip}
                        isExpanded={expandedTripId === trip.id}
                        onToggleExpand={() => handleToggleExpand(trip.id)}
                        selectedSeats={selectedSeats}
                        onToggleSeat={handleToggleSeat}
                        onProceed={handleProceedToCheckout}
                        onOpenReviews={() => handleOpenReviews(trip)}
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div id="popular-routes" className="space-y-12">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-brand-600 flex items-center justify-center shrink-0">
                      <QrCode className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">
                        Đặt Vé & Quét QR Tức Thì
                      </h4>
                      <p className="text-xs text-slate-500 mt-1">
                        Chọn ghế trực quan theo sơ đồ xe, thanh toán VietQR nhanh
                        chóng và nhận vé điện tử kèm mã QR qua email.
                      </p>
                    </div>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-brand-600 flex items-center justify-center shrink-0">
                      <MapPinned className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">
                        Theo Dõi Hành Trình Trực Tiếp
                      </h4>
                      <p className="text-xs text-slate-500 mt-1">
                        Xem vị trí xe theo thời gian thực trên bản đồ GPS, cập
                        nhật trạm dừng nghỉ và thời gian dự kiến đến bến.
                      </p>
                    </div>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-brand-600 flex items-center justify-center shrink-0">
                      <Gift className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">
                        Tích Điểm & Ưu Đãi Hội Viên
                      </h4>
                      <p className="text-xs text-slate-500 mt-1">
                        Tích lũy điểm thưởng sau mỗi chuyến đi, nâng hạng thành
                        viên và đổi mã giảm giá trực tiếp khi đặt vé.
                      </p>
                    </div>
                  </div>
                </div>

                {popularRoutes.length > 0 && <div>
                  <div className="flex items-center justify-between mb-6">
                    <div>
                      <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                        Tuyến Đường Phổ Biến
                      </h3>
                      <p className="text-xs text-slate-500">
                        Bấm vào bất kỳ tuyến nào để xem chuyến và chọn chỗ ngay
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {popularRoutes.map((route) => (
                      <div
                        key={route.id}
                        onClick={() => handleSelectPopularRoute(route)}
                        className="group bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-xs hover:shadow-xl transition-all duration-300 cursor-pointer hover:-translate-y-1"
                      >
                        <div className="relative h-44 overflow-hidden">
                          <img
                            src={route.image}
                            alt={`${route.origin} - ${route.destination}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent"></div>
                          <div className="absolute bottom-3 left-3 right-3 text-white">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 block">
                              {route.tripsCount} chuyến đang mở bán
                            </span>
                            <h4 className="text-lg font-black">
                              {route.origin} ➔ {route.destination}
                            </h4>
                          </div>
                        </div>

                        <div className="p-4 flex items-center justify-between bg-white">
                          <div>
                            <span className="text-[11px] text-slate-400 block">
                              Giá vé từ
                            </span>
                            <span className="text-base font-extrabold text-brand-700">
                              {route.price.toLocaleString("vi-VN")} đ
                            </span>
                          </div>

                          <div className="w-8 h-8 rounded-full bg-emerald-50 group-hover:bg-brand-600 text-brand-600 group-hover:text-white flex items-center justify-center transition-colors">
                            <ArrowRight className="w-4 h-4" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>}
              </div>
            )}
          </div>

          {/* Modal Thanh toán & Điền thông tin */}
          {activeCheckoutTrip && (
            <CheckoutModal
              trip={activeCheckoutTrip}
              selectedSeats={selectedSeats}
              currentUser={currentUser}
              onClose={() => setActiveCheckoutTrip(null)}
              onPaymentSuccess={handlePaymentSuccess}
            />
          )}
        </main>
      )}

      {/* 3. Modal Đăng nhập / Đăng ký */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          alert(`Đăng nhập thành công! Xin chào ${user.fullName}`);
        }}
      />

      {/* 4. Modal "Vé của tôi" */}
      <MyTicketsModal
        isOpen={isMyTicketsOpen}
        onClose={() => setIsMyTicketsOpen(false)}
        user={currentUser}
        ticketsList={userTickets}
        onCancelTicket={handleCancelTicket}
        onOpenReviews={(ticket) => {
          const matchedTrip = trips.find((t) => t.id === ticket.tripId) || {
            id: ticket.tripId,
            busName: ticket.tripName,
            busTypeName: "Chuyến xe của bạn",
            originStation: ticket.origin,
            destStation: ticket.destination,
            rating: 0,
            reviewsCount: 0,
          };
          handleOpenReviews(matchedTrip);
        }}
        onOpenTracking={(ticket) => {
          setIsMyTicketsOpen(false);
          setTrackingTicket(ticket);
        }}
        onShowQrTicket={(ticket) => {
          setIsMyTicketsOpen(false);
          setIsNewBooking(false); // Không bắn pháo hoa khi chỉ xem lại vé cũ
          setCompletedOrder({
            bookingCode: ticket.bookingCode,
            customer: {
              fullName: currentUser?.fullName || "Khách",
              phone: currentUser?.phone || "0903000001",
              email: currentUser?.email || "",
            },
            trip: {
              busName: ticket.tripName,
              busTypeName: "Vé đã đặt",
              plateNumber: ticket.plateNumber,
              departureTime: ticket.departureTime,
              arrivalTime: ticket.arrivalTime || "--:--",
              departureDate: ticket.departureDate || "",
              arrivalDate: ticket.arrivalDate || "",
              originStation: ticket.originStationName || ticket.origin,
              originCity: ticket.originCity || "",
              destStation: ticket.destinationStationName || ticket.destination,
              destinationCity: ticket.destinationCity || "",
            },
            selectedSeats: ticket.seats,
            totalPrice: ticket.totalPrice,
            paymentMethod: "QR_VNPAY",
            tickets: ticket.ticketsDetail || [],
          });
        }}
      />

      {/* Modal Đánh giá và nhận xét chất lượng chuyến xe */}
      <TripReviewsModal
        isOpen={Boolean(reviewTrip)}
        trip={reviewTrip}
        reviews={reviewTrip ? reviewsMap[reviewTrip.id] || [] : []}
        onAddReview={handleAddReview}
        currentUser={currentUser}
        onClose={() => setReviewTrip(null)}
      />

      {/* 6. Modal Theo dõi Bản đồ hành trình xe thời gian thực */}
      <TripTrackingModal
        isOpen={Boolean(trackingTicket)}
        ticket={trackingTicket}
        onClose={() => setTrackingTicket(null)}
      />

      {/* 7. Modal Hồ sơ Người dùng & Cài đặt */}
      <UserProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        currentUser={currentUser}
        onUpdateUser={(updatedUser) => setCurrentUser(updatedUser)}
        onOpenMyTickets={() => setIsMyTicketsOpen(true)}
        onLogout={() => {
          clearToken();
          setCurrentUser(null);
          setIsProfileOpen(false);
        }}
      />

      {/* Footer */}
      <footer className="bg-brand-950 text-emerald-100/75 py-10 border-t border-brand-900 text-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="GreenC Logo"
              className="w-8 h-8 rounded-lg object-cover shadow-xs"
            />
            <span className="text-white font-extrabold text-sm tracking-tight">
              GreenC
            </span>
            <span className="text-emerald-200/75">
              | Hệ thống đặt vé xe khách trực tuyến
            </span>
          </div>
          <p>© 2026 GreenC · Đồ án môn Phát triển phần mềm hướng dịch vụ</p>
        </div>
      </footer>
    </div>
  );
}
