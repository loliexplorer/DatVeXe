import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Send,
  Plus,
  RefreshCw,
  Clock,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  X,
  FileText,
} from "lucide-react";
import { toLocalDateString } from "../../utils/date";

const API_GATEWAY =
  import.meta.env.VITE_API_GATEWAY_URL || "http://localhost:8000";

const STATUS_CONFIG = {
  ASSIGNED: {
    label: "Chờ xuất bến",
    badge: "bg-amber-50 text-amber-700 border-amber-200",
  },
  IN_PROGRESS: {
    label: "Đang chạy",
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  DELAYED: {
    label: "Sự cố / Trễ",
    badge: "bg-rose-50 text-rose-700 border-rose-200",
  },
  COMPLETED: {
    label: "Hoàn thành",
    badge: "bg-slate-100 text-slate-700 border-slate-200",
  },
  CANCELLED: {
    label: "Đã hủy",
    badge: "bg-slate-100 text-slate-500 border-slate-200",
  },
};

export default function AdminDispatchPanel({
  token,
  trips = [],
  users = [],
  buses = [],
  searchQuery = "",
}) {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [updatingId, setUpdatingId] = useState(null);
  const [editingAssignmentId, setEditingAssignmentId] = useState(null);

  // Form phân công mới
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formMessage, setFormMessage] = useState(null);
  const [form, setForm] = useState({
    trip_id: "",
    driver_id: "",
    bus_plate: "",
    route_name: "",
    shift_date: toLocalDateString(),
    departure_time: "08:00",
    notes: "",
  });

  // Modal nhật ký hành trình
  const [logModalTrip, setLogModalTrip] = useState(null);
  const [journeyLogs, setJourneyLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const drivers = useMemo(
    () =>
      users.filter(
        (u) =>
          String(u.role || "").toUpperCase() === "DRIVER" &&
          u.active !== false && Number(u.is_active ?? 1) !== 0 &&
          String(u.status || "ACTIVE").toUpperCase() !== "INACTIVE"
      ),
    [users]
  );

  const fetchAssignments = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const resp = await fetch(`${API_GATEWAY}/api/dispatch/assignments`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || data.success === false) {
        throw new Error(
          data.message || "Không thể tải danh sách điều phối tài xế."
        );
      }
      setAssignments(Array.isArray(data.data) ? data.data : []);
    } catch (err) {
      setError(err.message || "Lỗi kết nối Dispatch Service.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchAssignments();
  }, [fetchAssignments]);

  // Đồng bộ cập nhật trạng thái/nhật ký từ tài xế định kỳ, không cần admin tải lại thủ công.
  useEffect(() => {
    const timer = window.setInterval(() => { fetchAssignments(); }, 30000);
    return () => window.clearInterval(timer);
  }, [fetchAssignments]);

  // Khi chọn chuyến xe trong form -> tự điền tuyến, biển số, ngày giờ
  const handleSelectTrip = (tripIdVal) => {
    const found = trips.find((t) => String(t.id) === String(tripIdVal));
    if (!found) {
      setForm((prev) => ({ ...prev, trip_id: tripIdVal }));
      return;
    }
    // departureRaw là giá trị gốc từ API; "departure" chỉ là chuỗi hiển thị dạng vi-VN
    const departDate = found.departureRaw ? new Date(found.departureRaw) : null;
    const hasDate = departDate && !Number.isNaN(departDate.getTime());
    setForm((prev) => ({
      ...prev,
      trip_id: String(found.id),
      route_name: found.route || prev.route_name,
      bus_plate:
        (found.busPlate && found.busPlate !== "—" ? found.busPlate : "") ||
        (found.plate && found.plate !== "—" ? found.plate : "") ||
        (found.bus && found.bus !== "—" ? found.bus : "") ||
        prev.bus_plate ||
        buses[0]?.plate_number ||
        buses[0]?.plate ||
        "",
      shift_date: hasDate ? toLocalDateString(departDate) : prev.shift_date,
      departure_time: hasDate
        ? `${String(departDate.getHours()).padStart(2, "0")}:${String(departDate.getMinutes()).padStart(2, "0")}`
        : prev.departure_time,
    }));
  };

  const handleCreateAssignment = async (e) => {
    e.preventDefault();
    setFormMessage(null);

    const driver = drivers.find((d) => String(d.id) === String(form.driver_id));
    if (!form.trip_id || !driver || !form.bus_plate.trim() || !form.route_name.trim()) {
      setFormMessage({
        type: "error",
        text: "Vui lòng chọn đầy đủ chuyến xe, tài xế, biển số và tuyến đường!",
      });
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch(`${API_GATEWAY}/api/dispatch/assignments${editingAssignmentId ? `/${editingAssignmentId}` : ""}`, {
        method: editingAssignmentId ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          trip_id: Number(form.trip_id),
          driver_id: Number(driver.id),
          driver_name: driver.name || driver.fullName || driver.full_name,
          bus_plate: form.bus_plate.trim(),
          route_name: form.route_name.trim(),
          shift_date: form.shift_date,
          departure_time: form.departure_time,
          notes: form.notes.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || data.success === false) {
        throw new Error(data.message || "Không thể tạo phân công ca chạy.");
      }

      setFormMessage({
        type: "success",
        text: data.message || (editingAssignmentId ? "Cập nhật phân công thành công!" : "Phân công tài xế thành công!"),
      });
      setEditingAssignmentId(null);
      setForm((prev) => ({ ...prev, trip_id: "", notes: "" }));
      await fetchAssignments();
    } catch (err) {
      setFormMessage({ type: "error", text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (assignmentId, nextStatus) => {
    setUpdatingId(assignmentId);
    try {
      const resp = await fetch(
        `${API_GATEWAY}/api/dispatch/assignments/${assignmentId}/status`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || data.success === false) {
        throw new Error(data.message || "Không thể cập nhật trạng thái ca chạy.");
      }
      await fetchAssignments();
    } catch (err) {
      alert(err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const editAssignment = (item) => {
    setEditingAssignmentId(item.id);
    setForm({
      trip_id:String(item.trip_id), driver_id:String(item.driver_id),
      bus_plate:item.bus_plate || "", route_name:item.route_name || "",
      shift_date:String(item.shift_date).slice(0,10),
      departure_time:String(item.departure_time).slice(0,5), notes:item.notes || "",
    });
    setShowCreateForm(true);
    setFormMessage(null);
  };
  const cancelAssignment = async (item) => {
    if (!window.confirm(`Hủy phân công CA-${String(item.id).padStart(4,"0")}?`)) return;
    try {
      const resp=await fetch(`${API_GATEWAY}/api/dispatch/assignments/${item.id}`,{method:"DELETE",headers:{Authorization:`Bearer ${token}`}});
      const data=await resp.json().catch(()=>({}));
      if(!resp.ok||data.success===false) throw new Error(data.message||"Không thể hủy phân công.");
      await fetchAssignments();
    } catch(error) { alert(error.message); }
  };

  const openLogsModal = async (assignment) => {
    setLogModalTrip(assignment);
    setJourneyLogs([]);
    setLogsLoading(true);
    try {
      const resp = await fetch(
        `${API_GATEWAY}/api/dispatch/trips/${assignment.trip_id}/logs`
      );
      const data = await resp.json().catch(() => ({}));
      setJourneyLogs(Array.isArray(data?.data?.logs) ? data.data.logs : []);
    } catch {
      setJourneyLogs([]);
    } finally {
      setLogsLoading(false);
    }
  };

  useEffect(() => {
    if (!logModalTrip?.trip_id) return undefined;
    let active = true;
    const refreshLogs = async () => {
      try {
        const resp = await fetch(`${API_GATEWAY}/api/dispatch/trips/${logModalTrip.trip_id}/logs`);
        const data = await resp.json().catch(() => ({}));
        if (active && resp.ok) setJourneyLogs(Array.isArray(data?.data?.logs) ? data.data.logs : []);
      } catch { /* giữ nhật ký đang hiển thị khi mạng tạm gián đoạn */ }
    };
    const timer = window.setInterval(refreshLogs, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [logModalTrip?.trip_id]);

  const summary = useMemo(() => {
    return {
      total: assignments.length,
      assigned: assignments.filter((a) => a.status === "ASSIGNED").length,
      inProgress: assignments.filter((a) => a.status === "IN_PROGRESS").length,
      delayed: assignments.filter((a) => a.status === "DELAYED").length,
      completed: assignments.filter((a) => a.status === "COMPLETED").length,
    };
  }, [assignments]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      if (statusFilter !== "ALL" && a.status !== statusFilter) return false;
      if (!q) return true;
      return [
        a.driver_name,
        a.bus_plate,
        a.route_name,
        a.notes,
        String(a.trip_id),
        String(a.id),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [assignments, statusFilter, searchQuery]);

  return (
    <section className="space-y-5">
      {/* KPI tổng quan điều phối */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Tổng ca phân công", summary.total, "text-slate-900"],
          ["Chờ xuất bến", summary.assigned, "text-amber-600"],
          ["Đang chạy", summary.inProgress, "text-[#054241]"],
          ["Sự cố / Trễ giờ", summary.delayed, "text-rose-600"],
        ].map(([label, value, tone]) => (
          <div
            key={label}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <p className="text-sm font-medium text-slate-500">{label}</p>
            <p className={`mt-2 text-2xl font-black ${tone}`}>
              {loading ? "…" : value}
            </p>
          </div>
        ))}
      </div>

      {/* Thanh hành động + Bộ lọc trạng thái */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          {[
            ["ALL", `Tất cả (${summary.total})`],
            ["ASSIGNED", `Chờ xuất bến (${summary.assigned})`],
            ["IN_PROGRESS", `Đang chạy (${summary.inProgress})`],
            ["DELAYED", `Sự cố (${summary.delayed})`],
            ["COMPLETED", `Hoàn thành (${summary.completed})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                statusFilter === key
                  ? "bg-[#B1D99A] text-[#601800] shadow-sm"
                  : "bg-white text-[#601800] border border-[#DAE5C7] hover:bg-[#DAE5C7]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchAssignments}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DAE5C7] bg-white px-3 py-2 text-xs font-bold text-[#601800] hover:bg-[#DAE5C7] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCreateForm((v) => !v);
              setFormMessage(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#B1D99A] px-3.5 py-2 text-xs font-bold text-[#601800] shadow-sm hover:bg-[#054241] hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {showCreateForm ? "Đóng form" : "Phân công ca mới"}
          </button>
        </div>
      </div>

      {/* Form phân công tài xế mới */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateAssignment}
          className="rounded-2xl border border-[#DAE5C7] bg-white p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-extrabold text-[#054241] flex items-center gap-2">
                <Send className="h-4 w-4 text-[#054241]" />
                Phân công tài xế & xe cho chuyến đi (Dispatch Service)
              </h3>
              <p className="text-xs text-[#71695E] mt-0.5">
                Ca phân công sẽ đồng bộ ngay sang Cổng Tài xế (/driver.html) của tài xế được chọn.
              </p>
            </div>
          </div>

          {formMessage && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                formMessage.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {formMessage.text}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#601800]">
                Chọn chuyến xe *
              </label>
              <select
                required
                value={form.trip_id}
                onChange={(e) => handleSelectTrip(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#054241]"
              >
                <option value="">-- Chọn chuyến xe --</option>
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.id} · {t.route} ({t.departureTime || t.departure})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#601800]">
                Chọn tài xế *
              </label>
              <select
                required
                value={form.driver_id}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, driver_id: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#054241]"
              >
                <option value="">-- Chọn tài xế --</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    #{d.id} · {d.name || d.fullName || d.email}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#601800]">
                Biển số xe *
              </label>
              <input
                type="text"
                required
                value={form.bus_plate}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, bus_plate: e.target.value }))
                }
                placeholder="VD: 29B-999.88"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#054241]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#601800]">
                Tên tuyến đường *
              </label>
              <input
                type="text"
                required
                value={form.route_name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, route_name: e.target.value }))
                }
                placeholder="VD: Hà Nội → Sa Pa"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#054241]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#601800]">
                Ngày chạy *
              </label>
              <input
                type="date"
                required
                value={form.shift_date}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, shift_date: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#054241]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#601800]">
                Giờ xuất bến *
              </label>
              <input
                type="time"
                required
                value={form.departure_time}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    departure_time: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-[#054241]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#601800]">
              Ghi chú điều hành
            </label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, notes: e.target.value }))
              }
              placeholder="VD: Kiểm tra kỹ phanh, lốp và điều hòa trước khi xuất bến..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#054241]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setShowCreateForm(false); setEditingAssignmentId(null); }}
              className="rounded-xl border border-[#DAE5C7] bg-white px-4 py-2 text-xs font-bold text-[#601800] hover:bg-[#DAE5C7]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#B1D99A] px-5 py-2 text-xs font-bold text-[#601800] shadow-sm hover:bg-[#054241] hover:text-white disabled:opacity-50"
            >
              {submitting ? "Đang lưu..." : editingAssignmentId ? "Lưu thay đổi" : "Xác nhận phân công"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Bảng danh sách phân công */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Mã ca</th>
                <th className="px-4 py-3">Tài xế</th>
                <th className="px-4 py-3">Tuyến & Chuyến</th>
                <th className="px-4 py-3">Biển số</th>
                <th className="px-4 py-3">Lịch chạy</th>
                <th className="px-4 py-3">Cập nhật từ tài xế</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && assignments.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-sm text-slate-400"
                  >
                    Đang tải danh sách điều phối từ Dispatch Service...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-sm text-slate-400"
                  >
                    Chưa có ca phân công nào phù hợp.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const st =
                    STATUS_CONFIG[item.status] || STATUS_CONFIG.ASSIGNED;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 font-extrabold text-slate-900">
                        CA-{String(item.id).padStart(4, "0")}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-900">
                          {item.driver_name}
                        </p>
                        <p className="text-xs text-slate-400">
                          Driver ID: #{item.driver_id}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-800">
                          {item.route_name}
                        </p>
                        <p className="text-xs text-slate-400">
                          Chuyến #{item.trip_id}
                          {item.notes ? ` · ${item.notes}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-700">
                        {item.bus_plate}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#601800]">
                        <span className="font-bold text-slate-800">
                          {String(item.departure_time || "").slice(0, 5)}
                        </span>
                        <span className="block text-slate-400">
                          {String(item.shift_date || "").slice(0, 10)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        {item.latest_log_type ? <>
                          <p className={`text-xs font-extrabold ${item.latest_log_type === "INCIDENT" ? "text-rose-700" : "text-emerald-800"}`}>{item.latest_log_type} · {item.latest_log_checkpoint}</p>
                          <p className="mt-0.5 max-w-[220px] truncate text-[11px] text-slate-500" title={item.latest_log_description || ""}>{item.latest_log_description || "Không có ghi chú"}</p>
                          <p className="mt-0.5 text-[10px] text-slate-400">{item.latest_log_at ? new Date(item.latest_log_at).toLocaleString("vi-VN") : ""}</p>
                        </> : <span className="text-xs text-slate-400">Chưa có nhật ký</span>}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.badge}`}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <select
                            disabled={updatingId === item.id}
                            value={item.status}
                            onChange={(e) =>
                              handleStatusChange(item.id, e.target.value)
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-slate-700 outline-none focus:border-[#054241] disabled:opacity-50"
                          >
                            <option value="ASSIGNED">Chờ xuất bến</option>
                            <option value="IN_PROGRESS">Đang chạy</option>
                            <option value="DELAYED">Sự cố / Trễ</option>
                            <option value="COMPLETED">Hoàn thành</option>
                            <option value="CANCELLED">Hủy ca</option>
                          </select>
                          {item.status !== "COMPLETED" && item.status !== "CANCELLED" && <>
                          <button type="button" onClick={() => editAssignment(item)} className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs font-bold text-emerald-700">Sửa</button>
                          <button type="button" onClick={() => cancelAssignment(item)} className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-bold text-rose-600">Hủy phân công</button>
                          </>}
                          <button
                            type="button"
                            onClick={() => openLogsModal(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-[#601800] hover:bg-[#DAE5C7]"
                            title="Xem nhật ký hành trình & sự cố"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Nhật ký
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Nhật ký hành trình & Sự cố */}
      {logModalTrip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-slate-900 px-6 py-4 text-white">
              <div>
                <h3 className="text-base font-extrabold">
                  Nhật ký hành trình · CA-{String(logModalTrip.id).padStart(4, "0")}
                </h3>
                <p className="text-xs text-slate-300">
                  {logModalTrip.route_name} · Tài xế {logModalTrip.driver_name} ({logModalTrip.bus_plate})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLogModalTrip(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[65vh] overflow-y-auto p-6">
              {logsLoading ? (
                <p className="py-8 text-center text-sm text-slate-400">
                  Đang tải nhật ký hành trình...
                </p>
              ) : journeyLogs.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">
                  Chưa có mốc nhật ký hoặc báo cáo sự cố nào cho chuyến #{logModalTrip.trip_id}.
                </p>
              ) : (
                <ul className="space-y-3">
                  {journeyLogs.map((log) => (
                    <li
                      key={log.id}
                      className={`rounded-2xl border p-4 ${
                        log.event_type === "INCIDENT"
                          ? "border-rose-200 bg-rose-50/60"
                          : "border-slate-200 bg-slate-50/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                          {log.event_type === "INCIDENT" ? (
                            <AlertTriangle className="h-4 w-4 text-rose-600" />
                          ) : log.event_type === "ARRIVED" ? (
                            <CheckCircle2 className="h-4 w-4 text-[#054241]" />
                          ) : (
                            <MapPin className="h-4 w-4 text-[#054241]" />
                          )}
                          [{log.event_type}] {log.checkpoint_name}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Clock className="h-3 w-3" />
                          {log.logged_at
                            ? new Date(log.logged_at).toLocaleString("vi-VN")
                            : ""}
                        </span>
                      </div>
                      {log.description && (
                        <p className="mt-1.5 text-xs text-[#601800]">
                          {log.description}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
