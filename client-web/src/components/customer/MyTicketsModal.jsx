import React, { useMemo, useState } from 'react';
import { sendBookingEmailApi } from '../../services/busApi';
import { 
  X, Ticket, Calendar, MapPin, QrCode, Clock, 
  CheckCircle2, Navigation, AlertTriangle, ArrowRight,
  RotateCcw, Star, ShieldAlert, Mail, Send
} from 'lucide-react';

export default function MyTicketsModal({ 
  isOpen, 
  onClose, 
  user, 
  onShowQrTicket, 
  onOpenTracking, 
  ticketsList = [],
  onCancelTicket,
  onOpenReviews
}) {
  // Trạng thái modal xác nhận hủy vé
  const [ticketToCancel, setTicketToCancel] = useState(null);
  const [cancelSuccessMsg, setCancelSuccessMsg] = useState('');
  const [ticketToResend, setTicketToResend] = useState(null);
  const [resendEmail, setResendEmail] = useState('');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resendPreviewUrl, setResendPreviewUrl] = useState('');
  const [resendError, setResendError] = useState('');
  const [ticketFilter, setTicketFilter] = useState('ALL');

  const filteredTickets = useMemo(() => {
    const now = Date.now();
    return ticketsList.filter((ticket) => {
      if (ticketFilter === 'ALL') return true;
      if (ticketFilter === 'CANCELLED') return ticket.status === 'CANCELLED';

      if (ticket.status === 'CANCELLED') return false;
      const departure = ticket.departureFull
        ? new Date(ticket.departureFull).getTime()
        : (() => {
            const [day, month, year] = String(ticket.departureDate || '').split('/');
            const [hour = '0', minute = '0'] = String(ticket.departureTime || '00:00').split(':');
            if (!day || !month || !year) return NaN;
            return new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)).getTime();
          })();
      const hasDeparted =
        ['COMPLETED', 'USED', 'CHECKED_IN'].includes(String(ticket.status || '').toUpperCase()) ||
        (Number.isFinite(departure) && departure < now);

      return ticketFilter === 'USED' ? hasDeparted : !hasDeparted;
    });
  }, [ticketsList, ticketFilter]);

  if (!isOpen) return null;

  const openResend = (ticket) => {
    setTicketToResend(ticket);
    setResendEmail(ticket.customerEmail || user?.email || '');
    setResendMessage('');
    setResendPreviewUrl('');
    setResendError('');
  };

  const handleResendEmail = async (event) => {
    event.preventDefault();
    if (!ticketToResend || !resendEmail.trim()) {
      setResendError('Vui lòng nhập email nhận vé.');
      return;
    }
    const ticketRows = (ticketToResend.ticketsDetail || []).map((item) => ({
      seat_code: item.seat_code,
      passenger_name: item.passenger_name || ticketToResend.customerName || user?.fullName || 'Hành khách',
      qr_code: item.qr_code,
    })).filter((item) => item.qr_code);
    if (!ticketRows.length) {
      setResendError('Không tìm thấy mã QR của vé này nên chưa thể gửi lại.');
      return;
    }

    setResendLoading(true);
    setResendError('');
    setResendMessage('');
    try {
      const sendResult = await sendBookingEmailApi({
        user_id: user?.id || null,
        booking_code: ticketToResend.bookingCode,
        customer_name: ticketToResend.customerName || user?.fullName || 'Hành khách',
        customer_email: resendEmail.trim(),
        customer_phone: ticketToResend.customerPhone || '',
        route_name: `${ticketToResend.origin} → ${ticketToResend.destination}`,
        departure_time: `${ticketToResend.departureDate || ''} ${ticketToResend.departureTime || ''}`.trim(),
        bus_plate: ticketToResend.plateNumber || '',
        total_amount: ticketToResend.totalPrice || 0,
        tickets: ticketRows,
      });
      const delivery = sendResult?.data || sendResult;
      if (delivery?.mode === 'SIMULATED_LOCAL' || delivery?.status === 'FAILED') {
        setResendError('Máy chủ chưa cấu hình SMTP gửi thật. Email chưa được chuyển tới người nhận.');
      } else if (delivery?.mode === 'ETHEREAL_PREVIEW' && delivery?.preview_url) {
        setResendMessage('Email đã được tạo trong hộp thư thử nghiệm. Đây chưa phải email gửi tới người nhận thật.');
        setResendPreviewUrl(delivery.preview_url);
      } else {
        setResendMessage(`Đã gửi lại vé đến ${resendEmail.trim()}.`);
      }
    } catch (error) {
      setResendError(error.message || 'Không thể gửi lại vé lúc này.');
    } finally {
      setResendLoading(false);
    }
  };

  const handleConfirmCancel = () => {
    if (!ticketToCancel) return;
    onCancelTicket(ticketToCancel.id);
    setCancelSuccessMsg(`Đã hủy thành công vé ${ticketToCancel.bookingCode}. Tiền hoàn đang được xử lý theo chính sách.`);
    setTicketToCancel(null);
    setTimeout(() => setCancelSuccessMsg(''), 4000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col border border-slate-200 overflow-hidden relative">
        
        {/* Header Modal */}
        <div className="sticky top-0 bg-white/95 backdrop-blur-md px-6 py-4 border-b border-slate-100 flex items-center justify-between z-10 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center font-bold">
              <Ticket className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-lg text-slate-900">Vé của tôi</h3>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-brand-100 text-brand-800">
                  {ticketsList.length} vé
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Tài khoản: <span className="font-bold text-slate-800">{user?.fullName || "Khách hàng"}</span> ({user?.phone})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thông báo hủy vé thành công nếu có */}
        {cancelSuccessMsg && (
          <div className="mx-6 mt-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center gap-2 animate-fadeIn shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{cancelSuccessMsg}</span>
          </div>
        )}

        {/* Bộ lọc vé */}
        <div className="px-6 pt-4 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="tablist" aria-label="Lọc vé">
            {[
              { id: 'ALL', label: 'Tất cả' },
              { id: 'UPCOMING', label: 'Sắp tới' },
              { id: 'USED', label: 'Đã sử dụng' },
              { id: 'CANCELLED', label: 'Vé đã hủy' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={ticketFilter === item.id}
                onClick={() => setTicketFilter(item.id)}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition-all ${
                  ticketFilter === item.id
                    ? 'border-emerald-700 bg-emerald-700 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Nội dung danh sách vé */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {ticketsList.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <Ticket className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm font-semibold">Bạn chưa có đơn đặt vé nào</p>
              <p className="text-xs text-slate-400 mt-1">Hãy tìm kiếm chuyến xe và đặt vé ngay nhé!</p>
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="py-10 text-center text-sm font-medium text-slate-400">
              Không có vé trong mục này.
            </div>
          ) : (
            filteredTickets.map(ticket => {
              const isCancelled = ticket.status === 'CANCELLED';
              // Chuyến bị nhà xe hủy -> luôn cho phép hủy vé & hoàn tiền, không giới hạn 15 phút
              const isTripCancelled = ticket.tripStatus === 'CANCELLED';
              const isRefundExpired = ticket.refundableUntil ? new Date() > new Date(ticket.refundableUntil) : false;
              const canCancel = isTripCancelled || !isRefundExpired;
              const refundDeadlineText = ticket.refundableUntil
                ? new Date(ticket.refundableUntil).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
                : null;

              return (
                <div 
                  key={ticket.id}
                  className={`rounded-2xl border p-5 transition-all ${
                    isCancelled 
                      ? "bg-slate-100/70 border-slate-200 opacity-75" 
                      : "bg-white hover:bg-[#F8FBF5] border-[#DAE5C7] shadow-sm hover:shadow-md hover:border-[#B1D99A]"
                  }`}
                >
                  {/* Header vé */}
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <span className={`font-mono font-bold text-xs px-2.5 py-1 rounded-md ${
                        isCancelled ? "bg-slate-200 text-slate-500 line-through" : "bg-slate-200/80 text-slate-700"
                      }`}>
                        {ticket.bookingCode}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 hidden sm:inline">
                        BKS: {ticket.plateNumber}
                      </span>
                    </div>

                    {isCancelled ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                        <AlertTriangle className="w-3.5 h-3.5" /> {ticket.statusText || "Đã hủy"}
                      </span>
                    ) : ticket.status === 'PENDING' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                        <AlertTriangle className="w-3.5 h-3.5" /> {ticket.statusText || "Chờ thanh toán"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-brand-800 border border-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {ticket.statusText || "Đã thanh toán"}
                      </span>
                    )}
                  </div>

                  {/* Thông tin chuyến */}
                  <div className="py-4 space-y-2">
                    <h4 className="font-bold text-slate-900 text-base">{ticket.tripName}</h4>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-emerald-50/70 p-2.5">
                        <span className="block text-[10px] font-bold uppercase tracking-wide text-emerald-700">Điểm đi</span>
                        <span className="mt-1 flex items-center gap-1 font-bold text-slate-800">
                          <Clock className="w-3.5 h-3.5 text-brand-700" />
                          {ticket.departureTime || "--:--"}
                          {ticket.departureDate ? ` · ${ticket.departureDate}` : ""}
                        </span>
                        <span className="mt-1 block text-slate-600">{ticket.origin}</span>
                      </div>
                      <div className="rounded-lg bg-sky-50/70 p-2.5">
                        <span className="block text-[10px] font-bold uppercase tracking-wide text-sky-700">Điểm đến</span>
                        <span className="mt-1 flex items-center gap-1 font-bold text-slate-800">
                          <Clock className="w-3.5 h-3.5 text-sky-700" />
                          {ticket.arrivalTime || "--:--"}
                          {ticket.arrivalDate ? ` · ${ticket.arrivalDate}` : ""}
                        </span>
                        <span className="mt-1 block text-slate-600">{ticket.destination}</span>
                      </div>
                    </div>

                    {isTripCancelled && !isCancelled && (
                      <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                        <span>
                          <strong>Nhà xe đã hủy chuyến này.</strong> Bạn có thể bấm "Hủy vé & nhận hoàn tiền" để được hoàn 100% giá vé (không giới hạn thời gian).
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Footer vé: Ghế, Tiền và Các nút hành động */}
                  <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <span className="text-[11px] text-slate-400 block">Ghế đã đặt:</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {ticket.seats.map(s => (
                          <span key={s} className={`px-2 py-0.5 rounded font-bold text-xs ${
                            isCancelled ? "bg-slate-200 text-slate-400 line-through" : "bg-brand-100 text-brand-800"
                          }`}>
                            {s}
                          </span>
                        ))}
                        <span className="text-xs text-slate-500 font-medium ml-1">
                          ({ticket.totalPrice.toLocaleString('vi-VN')} đ)
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                      {!isCancelled && (
                        <>
                          {/* Nút Hủy vé (khi còn trong hạn hoàn vé, hoặc khi chuyến đã bị nhà xe hủy) */}
                          {canCancel ? (
                            <button
                              type="button"
                              onClick={() => setTicketToCancel(ticket)}
                              className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center gap-1 transition-all"
                              title={isTripCancelled
                                ? "Chuyến đã bị hủy - hủy vé để nhận hoàn tiền 100%"
                                : refundDeadlineText ? `Được phép hoàn/hủy đến ${refundDeadlineText}` : "Yêu cầu hủy vé và hoàn tiền"}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>
                                {isTripCancelled
                                  ? 'Hủy vé & nhận hoàn tiền'
                                  : `Hủy vé ${refundDeadlineText ? `(trước ${refundDeadlineText})` : ''}`}
                              </span>
                            </button>
                          ) : (
                            <span className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 font-semibold text-[11px]">
                              {ticket.pointsAwarded ? '⭐ Đã cộng điểm hội viên' : 'Hết hạn hoàn vé (đang cộng điểm...)'}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => openResend(ticket)}
                            className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold text-xs flex items-center gap-1 transition-all"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Gửi lại vé</span>
                          </button>

                          {/* Nút Theo dõi hành trình */}
                          <button
                            type="button"
                            onClick={() => onOpenTracking(ticket)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-brand-800 border border-brand-200 font-bold text-xs flex items-center gap-1 transition-all"
                          >
                            <Navigation className="w-3.5 h-3.5 text-brand-600" />
                            <span>Theo dõi xe</span>
                          </button>

                          {/* Nút Xem mã QR */}
                          <button
                            type="button"
                            onClick={() => onShowQrTicket(ticket)}
                            className="px-3.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white font-bold text-xs flex items-center gap-1 transition-all shadow-xs"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>Mã QR</span>
                          </button>
                        </>
                      )}

                      {/* Nút Đánh giá chuyến xe */}
                      <button
                        type="button"
                        onClick={() => onOpenReviews(ticket)}
                        className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs flex items-center gap-1 transition-all"
                        title="Đánh giá chất lượng chuyến xe"
                      >
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        <span>Đánh giá</span>
                      </button>
                    </div>
                  </div>

                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-6 py-3.5 border-t border-slate-100 text-right shrink-0">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 transition-all shadow-xs"
          >
            Đóng
          </button>
        </div>

        {ticketToResend && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/70 p-4">
            <form onSubmit={handleResendEmail} className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-lg font-black text-slate-900">Gửi lại vé điện tử</h4>
                  <p className="mt-1 text-xs text-slate-500">Đơn {ticketToResend.bookingCode}</p>
                </div>
                <button type="button" onClick={() => setTicketToResend(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Đóng">✕</button>
              </div>
              <label className="block text-xs font-bold text-slate-700">
                Email nhận vé
                <input
                  type="email"
                  required
                  value={resendEmail}
                  onChange={(event) => setResendEmail(event.target.value)}
                  placeholder="Nhập email chính xác"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                />
              </label>
              <div className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
                Hiện hệ thống đã tích hợp gửi vé qua email. Gửi SMS chưa khả dụng vì dự án chưa cấu hình nhà cung cấp SMS.
              </div>
              {resendError && <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{resendError}</p>}
              {resendMessage && (
                <div className="space-y-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
                  <p>{resendMessage}</p>
                  {resendPreviewUrl && (
                    <a href={resendPreviewUrl} target="_blank" rel="noreferrer" className="inline-flex font-bold underline">
                      Mở bản xem trước email thử nghiệm
                    </a>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setTicketToResend(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600">Đóng</button>
                <button type="submit" disabled={resendLoading} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  <Send className="h-3.5 w-3.5" /> {resendLoading ? 'Đang gửi...' : 'Gửi lại qua email'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODAL POPUP: XÁC NHẬN HỦY VÉ & CHÍNH SÁCH HOÀN TIỀN */}
        {ticketToCancel && (
          <div className="absolute inset-0 z-20 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
              
              <div className="flex items-center gap-3 text-rose-600">
                <div className="w-12 h-12 rounded-2xl bg-rose-100 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-6 h-6 text-rose-600" />
                </div>
                <div>
                  <h4 className="font-black text-base text-slate-900">Xác nhận Hủy Vé Xe?</h4>
                  <p className="text-xs text-slate-500">Mã đơn: <span className="font-mono font-bold text-slate-800">{ticketToCancel.bookingCode}</span></p>
                </div>
              </div>

              {/* Thông tin vé hủy */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Chuyến đi:</span>
                  <span className="font-bold text-slate-800">{ticketToCancel.tripName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Ghế hủy:</span>
                  <span className="font-bold text-brand-700">{ticketToCancel.seats.join(', ')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Tổng tiền đã thanh toán:</span>
                  <span className="font-bold text-slate-900">{ticketToCancel.totalPrice.toLocaleString('vi-VN')} đ</span>
                </div>
              </div>

              {/* Chuyến bị nhà xe hủy: hoàn 100%, không áp dụng các mốc thời gian bên dưới */}
              {ticketToCancel.tripStatus === 'CANCELLED' && (
                <div className="bg-rose-50 p-3.5 rounded-xl border border-rose-200 text-xs text-rose-800">
                  <span className="font-bold block">🚫 Chuyến này đã bị nhà xe hủy</span>
                  <p>Bạn được hoàn <strong>100%</strong> số tiền đã thanh toán. Điểm hội viên đã cộng cho đơn này (nếu có) sẽ được thu hồi.</p>
                </div>
              )}

              {/* Bảng chính sách hoàn tiền */}
              <div className="bg-amber-50/70 p-3.5 rounded-xl border border-amber-200/80 text-xs text-amber-900 space-y-1">
                <span className="font-bold block text-amber-800">📋 Chính sách hoàn hủy của nhà xe:</span>
                <p>• Hủy trước 24 giờ khởi hành: <strong className="text-emerald-700">Hoàn 100%</strong> (phí 0đ)</p>
                <p>• Hủy từ 12 - 24 giờ khởi hành: <strong>Hoàn 50%</strong> giá trị vé</p>
                <p>• Hủy dưới 12 giờ: Không áp dụng hoàn tiền</p>
                <p className="text-[11px] text-amber-700 pt-1">
                  * Số tiền hoàn sẽ tự động được gửi lại qua phương thức thanh toán ban đầu của quý khách.
                </p>
              </div>

              {/* Nút hành động */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setTicketToCancel(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all"
                >
                  Giữ lại vé
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCancel}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition-all shadow-md shadow-rose-600/20"
                >
                  Đồng ý hủy & Hoàn tiền
                </button>
              </div>

            </div>
          </div>
        )}

      </div>
    </div>
  );
}
