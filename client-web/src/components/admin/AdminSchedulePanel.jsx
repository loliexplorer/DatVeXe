import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AdminDispatchPanel from './AdminDispatchPanel';
import { CalendarClock, RefreshCw, Plus, PauseCircle, PlayCircle, Clock3, BusFront, UserRoundCheck, Info } from 'lucide-react';

const API = import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:8000';
const WEEKDAYS = [
  { value: 1, label: 'T2' }, { value: 2, label: 'T3' }, { value: 3, label: 'T4' },
  { value: 4, label: 'T5' }, { value: 5, label: 'T6' }, { value: 6, label: 'T7' }, { value: 0, label: 'CN' },
];
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function AdminSchedulePanel({ token, trips = [], users = [], buses = [], searchQuery = '' }) {
  const [routes, setRoutes] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [activeTab, setActiveTab] = useState('recurring');
  const [generatedTrips, setGeneratedTrips] = useState([]);
  const [tripDate, setTripDate] = useState(today());
  const [tripsLoading, setTripsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [generationIssues, setGenerationIssues] = useState([]);
  const [form, setForm] = useState({
    route_id: '', departure_times: ['06:00'], weekdays: [1, 2, 3, 4, 5, 6, 0],
    effective_from: today(), effective_until: '', bus_type: '', price: '',
  });

  const request = useCallback(async (path, options = {}) => {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) throw new Error(data.message || `Lỗi máy chủ (${response.status})`);
    return data;
  }, [token]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [routeData, scheduleData] = await Promise.all([
        request('/api/routes'),
        request('/api/trips/admin/schedules'),
      ]);
      setRoutes(Array.isArray(routeData.data) ? routeData.data : []);
      setSchedules(Array.isArray(scheduleData.data) ? scheduleData.data : []);
    } catch (err) { setError(err.message || 'Không thể tải lịch chạy.'); }
    finally { setLoading(false); }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const loadGeneratedTrips = useCallback(async () => {
    setTripsLoading(true);
    try {
      const data = await request(`/api/trips/admin/schedules/trips?date=${encodeURIComponent(tripDate)}`);
      setGeneratedTrips(Array.isArray(data.data) ? data.data : []);
    } catch (err) {
      setError(err.message || 'Không thể tải các chuyến đã sinh.');
    } finally { setTripsLoading(false); }
  }, [request, tripDate]);

  useEffect(() => { if (activeTab === 'trips') loadGeneratedTrips(); }, [activeTab, loadGeneratedTrips]);

  const cancelGeneratedTrip = async (trip) => {
    const bookingCount = Number(trip.booking_count || 0);
    const warning = bookingCount
      ? `Chuyến này đang có ${bookingCount} đơn đặt vé. Hủy chuyến sẽ không tự xóa đơn/vé; bạn cần xử lý thông báo và hoàn tiền riêng.

`
      : '';
    if (!window.confirm(`${warning}Bạn chắc chắn muốn hủy chuyến #${trip.id} ngày ${String(trip.departure).slice(0,16)}?`)) return;
    const reason = window.prompt('Nhập lý do hủy chuyến:', 'Điều chỉnh kế hoạch vận hành');
    if (reason === null) return;
    try {
      const result = await request(`/api/trips/admin/schedules/trips/${trip.id}/cancel`, { method: 'PATCH', body: JSON.stringify({ reason }) });
      const bookingWarning = result.data?.booking_action_required
        ? ` Có ${result.data.active_bookings} đơn đặt vé cần được thông báo và xử lý hoàn tiền.`
        : '';
      setNotice(`Đã hủy chuyến #${trip.id}. Các chuyến khác trong lịch định kỳ không bị ảnh hưởng.${bookingWarning}`);
      await loadGeneratedTrips();
      await load();
    } catch (err) { setError(err.message || 'Không thể hủy chuyến.'); }
  };

  const routeOptions = useMemo(() => routes.map((r) => ({
    id: r.id,
    label: `${r.origin_station} (${r.origin_city}) → ${r.dest_station} (${r.dest_city})`,
  })), [routes]);

  const previewRuns = useMemo(() => {
    if (!form.effective_from || !form.weekdays.length) return [];
    const effectiveFrom = new Date(`${form.effective_from}T00:00:00`);
    const todayDate = new Date(); todayDate.setHours(0, 0, 0, 0);
    const until = form.effective_until ? new Date(`${form.effective_until}T23:59:59`) : null;
    const runs = [];
    for (let offset = 0; offset < 30 && runs.length < 12; offset += 1) {
      const date = new Date(todayDate); date.setDate(todayDate.getDate() + offset);
      if (date < effectiveFrom) continue;
      if (until && date > until) break;
      if (!form.weekdays.includes(date.getDay())) continue;
      const dateLabel = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
      form.departure_times.forEach((time) => { if (time) runs.push(`${dateLabel} · ${time}`); });
      if (runs.length >= 12) break;
    }
    return runs.slice(0, 12);
  }, [form.effective_from, form.effective_until, form.weekdays, form.departure_times]);

  const toggleDay = (day) => setForm((current) => ({
    ...current,
    weekdays: current.weekdays.includes(day)
      ? current.weekdays.filter((value) => value !== day)
      : [...current.weekdays, day],
  }));

  const createSchedule = async (event) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const data = await request('/api/trips/admin/schedules', {
        method: 'POST',
        body: JSON.stringify({ ...form, route_id: Number(form.route_id), departure_times: form.departure_times, price: form.price || null, bus_type: form.bus_type || null, effective_until: form.effective_until || null }),
      });
      const generated = data.generation || {};
      setGenerationIssues(generated.issues || []);
      setNotice(`${data.message} Tạo mới ${generated.created || 0} chuyến; ${generated.skipped || 0} lượt chưa thể phân công.`);
      setForm((current) => ({ ...current, departure_times: ['06:00'], price: '' }));
      await load();
    } catch (err) { setError(err.message || 'Không thể tạo lịch chạy.'); }
    finally { setSaving(false); }
  };

  const generate = async () => {
    setGenerating(true); setError(''); setNotice('');
    try {
      const data = await request('/api/trips/admin/schedules/generate', { method: 'POST', body: JSON.stringify({}) });
      const result = data.data || {};
      setGenerationIssues(result.issues || []);
      setNotice(`${data.message} ${result.skipped || 0} lượt chưa thể phân công.`);
      await load();
    } catch (err) { setError(err.message || 'Không thể sinh chuyến.'); }
    finally { setGenerating(false); }
  };

  const toggleSchedule = async (schedule) => {
    setError(''); setNotice('');
    try {
      await request(`/api/trips/admin/schedules/${schedule.id}`, {
        method: 'PATCH', body: JSON.stringify({ is_active: !Number(schedule.is_active) }),
      });
      setNotice(Number(schedule.is_active) ? 'Đã tạm dừng lịch chạy.' : 'Đã kích hoạt lịch chạy.');
      await load();
    } catch (err) { setError(err.message || 'Không thể cập nhật lịch chạy.'); }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 text-[#0B8A65]"><CalendarClock className="h-5 w-5" /><span className="text-sm font-bold">Vận hành định kỳ</span></div>
          <h2 className="mt-1 text-2xl font-black text-[#054241]">Quản lý lịch chạy</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">Tạo lịch một lần, GreenC tự sinh chuyến và phân công xe/tài xế trong cửa sổ mở bán 30 ngày.</p>
        </div>
        <button type="button" onClick={generate} disabled={generating} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#054241] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#08635B] disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${generating ? 'animate-spin' : ''}`} /> {generating ? 'Đang tạo chuyến...' : 'Sinh chuyến ngay'}
        </button>
      </div>

      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2">
        {[['recurring','Lịch định kỳ'],['trips','Chuyến đã sinh'],['dispatch','Điều phối & nhật ký tài xế']].map(([key,label]) => <button key={key} type="button" onClick={() => setActiveTab(key)} className={`rounded-xl px-4 py-2 text-sm font-bold ${activeTab === key ? 'bg-[#054241] text-white' : 'text-slate-600 hover:bg-slate-50'}`}>{label}</button>)}
      </div>

      {activeTab === 'dispatch' && <AdminDispatchPanel token={token} trips={trips} users={users} buses={buses} searchQuery={searchQuery} />}

      {activeTab === 'trips' && <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="font-black text-[#054241]">Chuyến đã được sinh từ lịch</h3><p className="mt-1 text-xs text-slate-500">Chọn đúng ngày để xem các chuyến khởi hành trong ngày đó; hủy một chuyến không ảnh hưởng những ngày còn lại.</p></div><label className="text-xs font-bold text-slate-600">Ngày khởi hành<input type="date" value={tripDate} onChange={e=>setTripDate(e.target.value)} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm"/></label></div>
        {tripsLoading ? <p className="py-8 text-center text-sm text-slate-400">Đang tải chuyến...</p> : generatedTrips.length === 0 ? <p className="py-8 text-center text-sm text-slate-400">Không có chuyến được sinh từ lịch trong ngày đã chọn.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{['Mã chuyến','Tuyến','Xe / Tài xế','Khởi hành','Đến dự kiến','Đặt vé','Trạng thái','Thao tác'].map(x=><th key={x} className="px-4 py-3">{x}</th>)}</tr></thead><tbody>{generatedTrips.map(trip=><tr key={trip.id} className="border-t border-slate-100"><td className="px-4 py-3 font-bold">#{trip.id}</td><td className="px-4 py-3">{trip.route_name}</td><td className="px-4 py-3">{trip.bus_plate}<br/><span className="text-xs text-slate-500">{trip.driver_name || 'Chưa phân công'}</span></td><td className="px-4 py-3">{new Date(trip.departure).toLocaleString('vi-VN')}</td><td className="px-4 py-3">{new Date(trip.arrival).toLocaleString('vi-VN')}</td><td className="px-4 py-3">{trip.booking_count || 0}</td><td className="px-4 py-3">{trip.status}</td><td className="px-4 py-3">{!['CANCELLED','COMPLETED','DEPARTED'].includes(String(trip.status).toUpperCase()) && <button type="button" onClick={()=>cancelGeneratedTrip(trip)} className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50">Hủy chuyến</button>}</td></tr>)}</tbody></table></div>}
      </div>}

      {activeTab === 'recurring' && <>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4"><p className="text-xs font-semibold text-emerald-700">Cửa sổ mở bán</p><p className="mt-1 text-2xl font-black text-[#054241]">30 ngày</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold text-slate-500">Lịch đang hoạt động</p><p className="mt-1 text-2xl font-black text-[#054241]">{schedules.filter((s) => Number(s.is_active)).length}</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold text-slate-500">Chuyến tương lai đã sinh</p><p className="mt-1 text-2xl font-black text-[#054241]">{schedules.reduce((sum, s) => sum + Number(s.upcoming_trips || 0), 0)}</p></div>
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {notice && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
      {generationIssues.length > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900"><p className="font-bold">Các lượt chưa thể tạo ({generationIssues.length})</p><ul className="mt-2 list-disc space-y-1 pl-5">{generationIssues.slice(0, 8).map((issue, index) => <li key={`${issue.schedule_id}-${issue.departure_time}-${index}`}>{issue.departure_time}: {issue.reason}</li>)}</ul>{generationIssues.length > 8 && <p className="mt-2">Còn {generationIssues.length - 8} lượt khác chưa thể tạo.</p>}</div>}

      <form onSubmit={createSchedule} className="space-y-4 rounded-2xl border border-[#DAE5C7] bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2"><Plus className="h-5 w-5 text-emerald-600" /><h3 className="font-black text-[#054241]">Tạo lịch chạy định kỳ</h3></div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <label className="space-y-1 text-sm font-semibold text-slate-600 md:col-span-2 xl:col-span-2">Tuyến xe
            <select required value={form.route_id} onChange={(e) => setForm({ ...form, route_id: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-slate-800">
              <option value="">Chọn tuyến</option>{routeOptions.map((route) => <option key={route.id} value={route.id}>{route.label}</option>)}
            </select>
          </label>
          <div className="space-y-2 text-sm font-semibold text-slate-600">
            <div className="flex items-center justify-between"><span>Giờ khởi hành</span><button type="button" onClick={() => setForm((current) => ({ ...current, departure_times: current.departure_times.length < 12 ? [...current.departure_times, '12:00'] : current.departure_times }))} disabled={form.departure_times.length >= 12} className="rounded-lg border border-emerald-200 px-2.5 py-1 text-xs font-bold text-emerald-700 disabled:opacity-40">+ Thêm giờ</button></div>
            <div className="grid grid-cols-2 gap-2">{form.departure_times.map((time, index) => <div key={index} className="flex gap-1"><input type="time" required value={time} onChange={(e) => setForm((current) => ({ ...current, departure_times: current.departure_times.map((value, i) => i === index ? e.target.value : value) }))} className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-slate-800" />{form.departure_times.length > 1 && <button type="button" onClick={() => setForm((current) => ({ ...current, departure_times: current.departure_times.filter((_, i) => i !== index) }))} className="rounded-lg px-2 text-rose-600 hover:bg-rose-50" aria-label="Xóa giờ">×</button>}</div>)}</div>
            <p className="text-xs font-normal text-slate-400">Có thể tạo tối đa 12 khung giờ cho cùng một tuyến và các ngày đã chọn.</p>
          </div>
          <label className="space-y-1 text-sm font-semibold text-slate-600">Ngày bắt đầu
            <input type="date" required min={today()} value={form.effective_from} onChange={(e) => setForm({ ...form, effective_from: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-slate-800" />
          </label>
          <label className="space-y-1 text-sm font-semibold text-slate-600">Ngày kết thúc (không bắt buộc)
            <input type="date" min={form.effective_from} value={form.effective_until} onChange={(e) => setForm({ ...form, effective_until: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-slate-800" />
          </label>
          <label className="space-y-1 text-sm font-semibold text-slate-600">Ưu tiên loại xe
            <select value={form.bus_type} onChange={(e) => setForm({ ...form, bus_type: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-slate-800"><option value="">Bất kỳ loại xe phù hợp</option><option value="SEAT">Ghế ngồi</option><option value="SLEEPER">Giường nằm</option><option value="LIMOUSINE">Limousine</option></select>
          </label>
          <label className="space-y-1 text-sm font-semibold text-slate-600">Giá vé (để trống = giá cơ bản tuyến)
            <input type="number" min="0" step="1000" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="Theo giá tuyến" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-slate-800" />
          </label>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-slate-600">Ngày chạy trong tuần</p>
          <div className="flex flex-wrap gap-2">{WEEKDAYS.map((day) => {
            const selected = form.weekdays.includes(day.value);
            return <button key={day.value} type="button" onClick={() => toggleDay(day.value)} className={`rounded-lg px-3 py-2 text-sm font-bold ${selected ? 'bg-[#B1D99A] text-[#054241]' : 'border border-slate-200 bg-white text-slate-500'}`}>{day.label}</button>;
          })}</div>
        </div>
        <div className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-xs text-sky-800">
          <strong>Xem trước 30 ngày:</strong> {previewRuns.length} lượt khởi hành đầu tiên theo ngày/giờ đã chọn. Đây là lịch dự kiến trước khi phân công xe và tài xế.
          <div className="mt-2 flex flex-wrap gap-2">{previewRuns.length ? previewRuns.map((run, index) => <span key={`${run}-${index}`} className="rounded-md bg-white px-2 py-1 font-bold">{run}</span>) : <span className="font-normal">Chọn ngày chạy và giờ hợp lệ để xem trước.</span>}</div>
        </div>
        <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
          <p className="flex items-start gap-2 text-xs text-slate-500"><Info className="mt-0.5 h-4 w-4 shrink-0" />Hệ thống tự chọn xe và tài xế đang hoạt động, tránh trùng lịch và tự bổ sung chuyến mỗi 6 giờ.</p>
          <button type="submit" disabled={saving || !form.route_id || !form.weekdays.length} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#00A878] px-5 py-2.5 text-sm font-black text-white hover:bg-[#008E66] disabled:opacity-50">{saving ? 'Đang lưu...' : 'Tạo lịch và sinh chuyến'}</button>
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h3 className="font-black text-[#054241]">Danh sách lịch chạy</h3><p className="mt-1 text-xs text-slate-500">Tạm dừng lịch không xóa các chuyến đã tạo.</p></div><button type="button" onClick={load} className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:text-emerald-700" title="Tải lại"><RefreshCw className="h-4 w-4" /></button></div>
        {loading ? <p className="p-8 text-center text-sm text-slate-400">Đang tải lịch chạy...</p> : schedules.length === 0 ? <p className="p-8 text-center text-sm text-slate-400">Chưa có lịch chạy. Hãy tạo lịch đầu tiên.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Tuyến / giờ</th><th className="px-5 py-3">Ngày chạy</th><th className="px-5 py-3">Hiệu lực</th><th className="px-5 py-3">Loại xe</th><th className="px-5 py-3">Chuyến tương lai</th><th className="px-5 py-3">Trạng thái</th><th className="px-5 py-3">Thao tác</th></tr></thead><tbody>{schedules.map((schedule) => <tr key={schedule.id} className="border-t border-slate-100"><td className="px-5 py-4"><p className="font-bold text-[#054241]">{schedule.route_name}</p><p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Clock3 className="h-3 w-3" />{String(schedule.departure_time).slice(0, 5)}</p></td><td className="px-5 py-4">{parseWeekdaysLabel(schedule.weekdays)}</td><td className="px-5 py-4">{String(schedule.effective_from).slice(0, 10)}<br /><span className="text-xs text-slate-400">đến {schedule.effective_until ? String(schedule.effective_until).slice(0, 10) : 'đến khi dừng'}</span></td><td className="px-5 py-4">{schedule.bus_type || 'Bất kỳ'}</td><td className="px-5 py-4 font-bold">{schedule.upcoming_trips}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${Number(schedule.is_active) ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{Number(schedule.is_active) ? 'Đang chạy' : 'Đã tạm dừng'}</span></td><td className="px-5 py-4"><button type="button" onClick={() => toggleSchedule(schedule)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:border-emerald-300">{Number(schedule.is_active) ? <><PauseCircle className="h-4 w-4" /> Tạm dừng</> : <><PlayCircle className="h-4 w-4" /> Kích hoạt</>}</button></td></tr>)}</tbody></table></div>}
      </div>
      <div className="rounded-xl border border-sky-100 bg-sky-50 p-4 text-xs leading-5 text-sky-800"><div className="flex items-center gap-2 font-bold"><BusFront className="h-4 w-4" /><UserRoundCheck className="h-4 w-4" /> Quy tắc phân công tự động</div><p className="mt-1">Chỉ chọn xe ACTIVE và tài xế có hồ sơ ACTIVE, tài khoản đang hoạt động. Cùng xe hoặc tài xế phải có khoảng nghỉ ít nhất 90 phút giữa hai chuyến. Nếu không đủ nguồn lực, chuyến được bỏ qua và sẽ được thử tạo lại ở lần đồng bộ tiếp theo.</p></div>
      </>}
    </section>
  );
}

function parseWeekdaysLabel(value) {
  const selected = new Set(String(value || '').split(',').map(Number));
  return WEEKDAYS.filter((day) => selected.has(day.value)).map((day) => day.label).join(', ') || '—';
}
