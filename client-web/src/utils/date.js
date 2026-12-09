// Ngày theo giờ máy người dùng dạng 'YYYY-MM-DD'.
// Không dùng toISOString(): hàm đó đổi sang UTC, ở Việt Nam (UTC+7) từ 00:00-07:00 sẽ ra ngày hôm trước.
export function toLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Ngày cách hôm nay `days` ngày (theo giờ máy), dạng 'YYYY-MM-DD'
export function localDateFromToday(days = 0) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toLocalDateString(date);
}
