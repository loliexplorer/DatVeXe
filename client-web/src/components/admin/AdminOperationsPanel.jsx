import React, { useEffect, useMemo, useState } from "react";

const API = `${import.meta.env.VITE_API_GATEWAY_URL || "http://localhost:8000"}/api`;
const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500";
const buttonClass = "rounded-xl px-3 py-2 text-sm font-semibold transition";
const blankStation = { name: "", city: "", address: "" };
const blankRoute = { origin_station_id: "", destination_station_id: "", distance_km: "", estimated_hours: "", base_price: "" };
const makeDefaultBusLayout = (floorCount = 2) => ({
  floors: Array.from({ length: floorCount }, () => ({ rows: [
    { position: "LEFT", count: 4, seat_type: "STANDARD" },
    { position: "CENTER", count: 2, seat_type: "VIP" },
    { position: "RIGHT", count: 4, seat_type: "STANDARD" },
  ] })),
});
const makeSeatBusLayout = (rowCount = 4) => ({
  floors: [{ rows: [
    { position: "LEFT", count: rowCount * 2, seat_type: "STANDARD" },
    { position: "RIGHT", count: rowCount * 2, seat_type: "STANDARD" },
  ] }],
});
const blankBus = { plate_number: "", bus_type: "SLEEPER", floor_count: "2", total_seats: "20", seat_row_count: "4", layout: makeDefaultBusLayout(2) };
const busLayoutTotal = (layout) => (layout?.floors || []).reduce((sum, floor) => sum + (floor.rows || []).reduce((n, row) => n + Number(row.count || 0), 0), 0);

export default function AdminOperationsPanel({ token }) {
  const [tab, setTab] = useState("routes");
  const [stations, setStations] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [buses, setBuses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(null);
  const [stationForm, setStationForm] = useState(blankStation);
  const [routeForm, setRouteForm] = useState(blankRoute);
  const [busForm, setBusForm] = useState(blankBus);

  const request = async (path, options = {}) => {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: { ...(options.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.body ? { "Content-Type": "application/json" } : {}) },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false || data.status === "error") throw new Error(data.message || "Yêu cầu không thành công.");
    return data;
  };
  const refresh = async () => {
    setLoading(true); setError("");
    try {
      const [stationData, routeData, busData] = await Promise.all([
        request("/stations"), request("/routes"), request("/trips/admin/buses"),
      ]);
      setStations(stationData.data || []);
      setRoutes(routeData.data || []);
      setBuses((busData.buses || []).map((b) => ({ ...b, plate_number: b.plate_number })));
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, [token]);

  const routeLabel = (r) => `${r.origin_station || ""} (${r.origin_city || ""}) → ${r.dest_station || ""} (${r.dest_city || ""})`;
  const startEditRoute = (r) => { setEditing(r.id); setRouteForm({ origin_station_id: String(r.origin_id), destination_station_id: String(r.dest_id), distance_km: r.distance_km, estimated_hours: r.estimated_hours, base_price: r.base_price }); setTab("routes"); };
  const startEditStation = (s) => { setEditing(s.id); setStationForm({ name:s.name, city:s.city, address:s.address }); setTab("stations"); };
  const startEditBus = (b) => {
    const layout = b.layout?.floors?.length ? b.layout : makeDefaultBusLayout(Number(b.floor_count) || 1);
    const leftCount = layout.floors[0]?.rows?.find(row => row.position === "LEFT")?.count || 8;
    setEditing(b.id); setBusForm({ plate_number:b.plate_number, bus_type:b.bus_type, floor_count:String(b.floor_count), total_seats:String(b.total_seats), seat_row_count:String(Math.max(4, Math.min(6, Math.round(leftCount / 2)))), layout }); setTab("buses");
  };
  const updateBusFloorCount = (value) => {
    const count = Number(value);
    setBusForm(old => ({ ...old, floor_count:value, layout:{ floors:Array.from({length:count},(_,i)=>old.layout?.floors?.[i] || makeDefaultBusLayout(1).floors[0]) } }));
  };
  const updateSeatBusRows = (value) => {
    const rowCount = Number(value);
    const layout = makeSeatBusLayout(rowCount);
    setBusForm(old => ({ ...old, bus_type: "SEAT", floor_count: "1", seat_row_count: value, layout, total_seats: String(busLayoutTotal(layout)) }));
  };
  const updateBusRow = (floorIndex, position, field, value) => {
    setBusForm(old => {
      const floors = old.layout.floors.map((floor,index) => index !== floorIndex ? floor : {
        ...floor,
        rows: (() => {
          const exists = floor.rows.find(row => row.position === position);
          if (!exists && field === "count" && Number(value) > 0) return [...floor.rows,{position,count:Number(value),seat_type:"STANDARD"}];
          return floor.rows.map(row => row.position === position ? {...row,[field]:field==="count"?Number(value):value} : row).filter(row=>Number(row.count)>0);
        })()
      });
      return {...old,layout:{floors},total_seats:String(busLayoutTotal({floors}))};
    });
  };
  const submit = async (event, kind) => {
    event.preventDefault(); setError(""); setNotice("");
    const configs = {
      stations: { path: editing ? `/trips/admin/stations/${editing}` : "/trips/admin/stations", method: editing ? "PUT" : "POST", body: stationForm },
      routes: { path: editing ? `/trips/admin/routes/${editing}` : "/trips/admin/routes", method: editing ? "PUT" : "POST", body: routeForm },
      buses: { path: editing ? `/trips/admin/buses/${editing}` : "/trips/admin/buses", method: editing ? "PUT" : "POST", body: { ...busForm, floor_count:Number(busForm.floor_count), total_seats:busLayoutTotal(busForm.layout) } },
    };
    try {
      const cfg=configs[kind]; await request(cfg.path,{method:cfg.method,body:JSON.stringify(cfg.body)});
      setNotice(editing ? "Đã cập nhật dữ liệu." : "Đã thêm dữ liệu.");
      setEditing(null); setStationForm(blankStation); setRouteForm(blankRoute); setBusForm(blankBus);
      await refresh();
    } catch(e) { setError(e.message); }
  };
  const remove = async (path, label) => {
    if (!window.confirm(`Xác nhận ${label}?`)) return;
    try { await request(path,{method:"DELETE"}); setNotice(`${label} thành công.`); await refresh(); }
    catch(e) { setError(e.message); }
  };
  const tabs = [{id:"routes",label:"Tuyến xe"},{id:"stations",label:"Điểm đi/đến"},{id:"buses",label:"Cấu hình xe"}];

  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-extrabold text-[#064542]">Quản lý vận hành</h2><p className="mt-1 text-sm text-slate-500">Quản lý tuyến xe, điểm đi/đến và phương tiện trên dữ liệu thực.</p></div>
      <button onClick={refresh} className={`${buttonClass} border border-slate-200 bg-white text-slate-700`}>↻ Làm mới</button>
    </div>
    <div className="flex flex-wrap gap-2">{tabs.map(t=><button key={t.id} onClick={()=>{setTab(t.id);setEditing(null);}} className={`${buttonClass} ${tab===t.id?"bg-emerald-700 text-white":"bg-white text-slate-600 border border-slate-200"}`}>{t.label}</button>)}</div>
    {error && <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    {notice && <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</div>}
    {loading && <p className="text-sm text-slate-500">Đang tải dữ liệu...</p>}

    {tab==="stations" && <>
      <form onSubmit={(e)=>submit(e,"stations")} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-4">
        <input className={inputClass} placeholder="Tên bến/điểm" required value={stationForm.name} onChange={e=>setStationForm({...stationForm,name:e.target.value})}/>
        <input className={inputClass} placeholder="Tỉnh/thành" required value={stationForm.city} onChange={e=>setStationForm({...stationForm,city:e.target.value})}/>
        <input className={inputClass} placeholder="Địa chỉ" required value={stationForm.address} onChange={e=>setStationForm({...stationForm,address:e.target.value})}/>
        <div className="flex gap-2"><button className={`${buttonClass} flex-1 bg-emerald-700 text-white`}>{editing?"Lưu điểm":"Thêm điểm"}</button>{editing&&<button type="button" onClick={()=>{setEditing(null);setStationForm(blankStation)}} className={`${buttonClass} bg-slate-100`}>Hủy</button>}</div>
      </form>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="w-full min-w-[650px] text-sm"><thead className="bg-slate-50"><tr>{["Tên điểm","Tỉnh/thành","Địa chỉ","Thao tác"].map(x=><th className="p-3 text-left" key={x}>{x}</th>)}</tr></thead><tbody>{stations.map(s=><tr className="border-t" key={s.id}><td className="p-3 font-semibold">{s.name}</td><td className="p-3">{s.city}</td><td className="p-3">{s.address}</td><td className="p-3"><button onClick={()=>startEditStation(s)} className="mr-3 text-emerald-700">Sửa</button><button onClick={()=>remove(`/trips/admin/stations/${s.id}`,"xóa điểm")} className="text-rose-600">Xóa</button></td></tr>)}</tbody></table></div>
    </>}

    {tab==="routes" && <>
      <form onSubmit={(e)=>submit(e,"routes")} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-3">
        <select required className={inputClass} value={routeForm.origin_station_id} onChange={e=>setRouteForm({...routeForm,origin_station_id:e.target.value})}><option value="">Chọn điểm đi</option>{stations.map(s=><option key={s.id} value={s.id}>{s.name} · {s.city}</option>)}</select>
        <select required className={inputClass} value={routeForm.destination_station_id} onChange={e=>setRouteForm({...routeForm,destination_station_id:e.target.value})}><option value="">Chọn điểm đến</option>{stations.map(s=><option key={s.id} value={s.id}>{s.name} · {s.city}</option>)}</select>
        <input className={inputClass} type="number" min="1" step="0.1" required placeholder="Khoảng cách (km)" value={routeForm.distance_km} onChange={e=>setRouteForm({...routeForm,distance_km:e.target.value})}/>
        <input className={inputClass} type="number" min="0.1" step="0.1" required placeholder="Thời gian (giờ)" value={routeForm.estimated_hours} onChange={e=>setRouteForm({...routeForm,estimated_hours:e.target.value})}/>
        <input className={inputClass} type="number" min="1" required placeholder="Giá cơ bản (đ)" value={routeForm.base_price} onChange={e=>setRouteForm({...routeForm,base_price:e.target.value})}/>
        <div className="flex gap-2"><button className={`${buttonClass} flex-1 bg-emerald-700 text-white`}>{editing?"Lưu tuyến":"Thêm tuyến"}</button>{editing&&<button type="button" onClick={()=>{setEditing(null);setRouteForm(blankRoute)}} className={`${buttonClass} bg-slate-100`}>Hủy</button>}</div>
      </form>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="w-full min-w-[800px] text-sm"><thead className="bg-slate-50"><tr>{["Tuyến","Km","Giờ dự kiến","Giá cơ bản","Thao tác"].map(x=><th className="p-3 text-left" key={x}>{x}</th>)}</tr></thead><tbody>{routes.map(r=><tr className="border-t" key={r.id}><td className="p-3 font-semibold">{routeLabel(r)}</td><td className="p-3">{r.distance_km}</td><td className="p-3">{r.estimated_hours}</td><td className="p-3">{Number(r.base_price).toLocaleString("vi-VN")} đ</td><td className="p-3"><button onClick={()=>startEditRoute(r)} className="mr-3 text-emerald-700">Sửa</button><button onClick={()=>remove(`/trips/admin/routes/${r.id}`,"xóa tuyến")} className="text-rose-600">Xóa</button></td></tr>)}</tbody></table></div>
    </>}

    {tab==="buses" && <>
      <form onSubmit={(e)=>submit(e,"buses")} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 md:grid-cols-3">
          <input className={inputClass} required placeholder="Biển số xe" value={busForm.plate_number} onChange={e=>setBusForm({...busForm,plate_number:e.target.value})}/>
          <select className={inputClass} value={busForm.bus_type} onChange={e=>{const type=e.target.value;if(type==="SEAT"){const rowCount=Number(busForm.seat_row_count||4);const layout=makeSeatBusLayout(rowCount);setBusForm(old=>({...old,bus_type:type,floor_count:"1",layout,total_seats:String(busLayoutTotal(layout))}));}else{const floors=type==="SLEEPER"?2:1;setBusForm(old=>({...old,bus_type:type,floor_count:String(floors),layout:makeDefaultBusLayout(floors)}));}}}>
            <option value="SEAT">Xe ghế ngồi</option><option value="SLEEPER">Xe giường nằm</option><option value="LIMOUSINE">Limousine</option>
          </select>
          <select className={inputClass} value={busForm.floor_count} disabled={busForm.bus_type!=="SLEEPER"} onChange={e=>updateBusFloorCount(e.target.value)}>
            <option value="1">1 tầng</option><option value="2">2 tầng</option>
          </select>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="font-bold text-slate-800">Cấu hình sơ đồ ghế</h3><p className="text-xs text-slate-500">Nhập số ghế/giường ở từng hàng. Để 0 nếu không sử dụng hàng đó.</p></div>
            <span className="rounded-lg bg-emerald-100 px-3 py-2 text-sm font-bold text-emerald-800">Tổng: {busLayoutTotal(busForm.layout)} chỗ</span>
          </div>
          {busForm.bus_type === "SEAT" ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h4 className="font-bold text-slate-700">Bố trí ghế 2 + lối đi + 2</h4>
              <p className="mt-1 text-xs text-slate-500">Mỗi hàng có 2 ghế bên trái, một lối đi ở giữa và 2 ghế bên phải. Xe ghế ngồi dùng 1 tầng.</p>
              <label className="mt-3 block text-sm font-semibold text-slate-700">Số hàng ghế</label>
              <select className={`${inputClass} mt-1 max-w-xs`} value={busForm.seat_row_count || "4"} onChange={e=>updateSeatBusRows(e.target.value)}>
                <option value="4">4 hàng (16 ghế)</option>
                <option value="6">6 hàng (24 ghế)</option>
              </select>
              <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
                <div className="rounded-lg bg-emerald-50 p-3"><div className="grid grid-cols-2 gap-2">{Array.from({length:Number(busForm.seat_row_count||4)},(_,i)=><React.Fragment key={i}><span className="rounded border bg-white py-2 text-xs font-bold">L{i*2+1+''}</span><span className="rounded border bg-white py-2 text-xs font-bold">L{i*2+2}</span></React.Fragment>)}</div></div>
                <div className="text-xs font-bold text-slate-400 [writing-mode:vertical-rl]">LỐI ĐI</div>
                <div className="rounded-lg bg-sky-50 p-3"><div className="grid grid-cols-2 gap-2">{Array.from({length:Number(busForm.seat_row_count||4)},(_,i)=><React.Fragment key={i}><span className="rounded border bg-white py-2 text-xs font-bold">R{i*2+1}</span><span className="rounded border bg-white py-2 text-xs font-bold">R{i*2+2}</span></React.Fragment>)}</div></div>
              </div>
              <p className="mt-3 text-center text-sm font-bold text-emerald-700">Tổng {busLayoutTotal(busForm.layout)} ghế</p>
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {busForm.layout.floors.map((floor,floorIndex)=><div key={floorIndex} className="rounded-xl border border-slate-200 bg-white p-3">
                <h4 className="mb-3 font-bold text-slate-700">Tầng {floorIndex+1}</h4>
                <div className="space-y-3">
                  {[["LEFT","Hàng trái (cửa sổ)"],["CENTER","Hàng giữa"],["RIGHT","Hàng phải (cửa sổ)"]].map(([position,label])=>{
                    const row=floor.rows.find(item=>item.position===position);
                    return <div key={position} className="grid grid-cols-[1fr_90px_130px] items-center gap-2">
                      <label className="text-sm text-slate-600">{label}</label>
                      <input className={inputClass} type="number" min="0" max="30" value={row?.count ?? 0} onChange={e=>updateBusRow(floorIndex,position,"count",e.target.value)}/>
                      <select className={inputClass} value={row?.seat_type || "STANDARD"} disabled={!row} onChange={e=>updateBusRow(floorIndex,position,"seat_type",e.target.value)}>
                        <option value="STANDARD">Tiêu chuẩn</option><option value="VIP">VIP</option><option value="CABIN_VIP">Cabin VIP</option>
                      </select>
                    </div>;
                  })}
                </div>
              </div>)}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={`${buttonClass} bg-emerald-700 text-white`}>{editing?"Lưu xe":"Thêm xe và sinh sơ đồ"}</button>
          {editing&&<button type="button" onClick={()=>{setEditing(null);setBusForm(blankBus)}} className={`${buttonClass} bg-slate-100`}>Hủy</button>}
        </div>
      </form>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="w-full min-w-[700px] text-sm"><thead className="bg-slate-50"><tr>{["Biển số","Loại xe","Tầng","Ghế/giường","Trạng thái","Thao tác"].map(x=><th className="p-3 text-left" key={x}>{x}</th>)}</tr></thead><tbody>{buses.map(b=><tr className="border-t" key={b.id}><td className="p-3 font-semibold">{b.plate_number}</td><td className="p-3">{b.bus_type}</td><td className="p-3">{b.floor_count}</td><td className="p-3">{b.total_seats}</td><td className="p-3">{b.status}</td><td className="p-3"><button onClick={()=>startEditBus(b)} className="mr-3 text-emerald-700">Sửa</button><button onClick={()=>remove(`/trips/admin/buses/${b.id}`,"ngừng hoạt động xe")} className="text-rose-600">Ngừng</button></td></tr>)}</tbody></table></div>
    </>}
  </section>;
}
