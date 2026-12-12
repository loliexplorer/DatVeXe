const { pool } = require('../config/db');

// 1. [GET] /api/stations - Lấy danh sách tất cả bến xe / điểm đón trả
async function getAllStations(req, res) {
  try {
    const [stations] = await pool.query('SELECT id, name, city, address FROM stations ORDER BY city ASC, name ASC');
    return res.status(200).json({
      success: true,
      data: stations
    });
  } catch (error) {
    console.error('Lỗi getAllStations:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi lấy danh sách bến xe.'
    });
  }
}

// 2. [GET] /api/routes - Lấy danh sách tuyến đường
async function getAllRoutes(req, res) {
  try {
    const [routes] = await pool.query(`
      SELECT r.id, r.distance_km, r.estimated_hours, r.base_price,
             s1.id as origin_id, s1.name as origin_station, s1.city as origin_city,
             s2.id as dest_id, s2.name as dest_station, s2.city as dest_city
      FROM routes r
      JOIN stations s1 ON r.origin_station_id = s1.id
      JOIN stations s2 ON r.destination_station_id = s2.id
      ORDER BY r.id ASC
    `);

    return res.status(200).json({
      success: true,
      data: routes
    });
  } catch (error) {
    console.error('Lỗi getAllRoutes:', error);
    return res.status(500).json({
      success: false,
      message: 'Lỗi máy chủ khi lấy danh sách tuyến đường.'
    });
  }
}


async function createStation(req, res) {
  const { name, city, address } = req.body || {};
  if (!name?.trim() || !city?.trim() || !address?.trim()) return res.status(400).json({success:false,message:'Vui lòng nhập tên điểm, tỉnh/thành và địa chỉ.'});
  try { const [result]=await pool.execute('INSERT INTO stations (name,city,address) VALUES (?,?,?)',[name.trim(),city.trim(),address.trim()]); return res.status(201).json({success:true,message:'Đã thêm điểm đi/đến.',data:{id:result.insertId}}); }
  catch(error){return res.status(500).json({success:false,message:'Không thể thêm điểm: '+error.message});}
}
async function updateStation(req,res){
  const id=Number(req.params.id); const {name,city,address}=req.body||{};
  if(!Number.isInteger(id)||id<1||!name?.trim()||!city?.trim()||!address?.trim()) return res.status(400).json({success:false,message:'Thông tin điểm chưa hợp lệ.'});
  try{const [result]=await pool.execute('UPDATE stations SET name=?,city=?,address=? WHERE id=?',[name.trim(),city.trim(),address.trim(),id]); if(!result.affectedRows)return res.status(404).json({success:false,message:'Không tìm thấy điểm.'}); return res.json({success:true,message:'Đã cập nhật điểm.'});}
  catch(error){return res.status(500).json({success:false,message:'Không thể cập nhật điểm: '+error.message});}
}
async function deleteStation(req,res){
  const id=Number(req.params.id);
  try{const [refs]=await pool.execute('SELECT COUNT(*) total FROM routes WHERE origin_station_id=? OR destination_station_id=?',[id,id]); if(Number(refs[0].total)>0)return res.status(409).json({success:false,message:'Điểm đang thuộc tuyến xe. Hãy xóa/cập nhật các tuyến liên quan trước.'}); const [result]=await pool.execute('DELETE FROM stations WHERE id=?',[id]); if(!result.affectedRows)return res.status(404).json({success:false,message:'Không tìm thấy điểm.'}); return res.json({success:true,message:'Đã xóa điểm.'});}
  catch(error){return res.status(500).json({success:false,message:'Không thể xóa điểm: '+error.message});}
}
async function createRoute(req,res){
  const {origin_station_id,destination_station_id,distance_km,estimated_hours,base_price}=req.body||{};
  if(!origin_station_id||!destination_station_id||Number(origin_station_id)===Number(destination_station_id)||Number(distance_km)<=0||Number(estimated_hours)<=0||Number(base_price)<=0)return res.status(400).json({success:false,message:'Điểm đi/đến phải khác nhau; quãng đường, thời gian và giá phải lớn hơn 0.'});
  try{const [result]=await pool.execute('INSERT INTO routes (origin_station_id,destination_station_id,distance_km,estimated_hours,base_price) VALUES (?,?,?,?,?)',[origin_station_id,destination_station_id,distance_km,estimated_hours,base_price]);return res.status(201).json({success:true,message:'Đã tạo tuyến xe.',data:{id:result.insertId}});}
  catch(error){return res.status(500).json({success:false,message:'Không thể tạo tuyến: '+error.message});}
}
async function updateRoute(req,res){
  const id=Number(req.params.id); const {origin_station_id,destination_station_id,distance_km,estimated_hours,base_price}=req.body||{};
  if(!Number.isInteger(id)||id<1||!origin_station_id||!destination_station_id||Number(origin_station_id)===Number(destination_station_id)||Number(distance_km)<=0||Number(estimated_hours)<=0||Number(base_price)<=0)return res.status(400).json({success:false,message:'Thông tin tuyến chưa hợp lệ.'});
  try{const [result]=await pool.execute('UPDATE routes SET origin_station_id=?,destination_station_id=?,distance_km=?,estimated_hours=?,base_price=? WHERE id=?',[origin_station_id,destination_station_id,distance_km,estimated_hours,base_price,id]);if(!result.affectedRows)return res.status(404).json({success:false,message:'Không tìm thấy tuyến.'});return res.json({success:true,message:'Đã cập nhật tuyến.'});}
  catch(error){return res.status(500).json({success:false,message:'Không thể cập nhật tuyến: '+error.message});}
}
async function deleteRoute(req,res){
  const id=Number(req.params.id);
  if(!Number.isInteger(id)||id<1)return res.status(400).json({success:false,message:'Mã tuyến không hợp lệ.'});
  try{
    const [refs]=await pool.execute('SELECT COUNT(*) total FROM trips WHERE route_id=?',[id]);
    const [schedules]=await pool.execute('SELECT COUNT(*) total FROM trip_schedules WHERE route_id=?',[id]).catch(()=>[[{total:0}]]);
    if(Number(refs[0].total)>0||Number(schedules[0].total)>0)return res.status(409).json({success:false,message:'Tuyến đang được chuyến xe hoặc lịch chạy sử dụng. Hãy hủy/tạm dừng các lịch liên quan trước.'});
    const [result]=await pool.execute('DELETE FROM routes WHERE id=?',[id]);
    if(!result.affectedRows)return res.status(404).json({success:false,message:'Không tìm thấy tuyến.'});
    return res.json({success:true,message:'Đã xóa tuyến.'});
  }catch(error){return res.status(500).json({success:false,message:'Không thể xóa tuyến: '+error.message});}
}

module.exports = { getAllStations, getAllRoutes, createStation, updateStation, deleteStation, createRoute, updateRoute, deleteRoute };
