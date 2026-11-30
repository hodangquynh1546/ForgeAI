/** "An đang nhập…", "An và Bình đang nhập…" hoặc "Nhiều người đang nhập…". */
export const typingLabel = (names) => (names.length === 1 ? `${names[0]} đang nhập…` : names.length === 2 ? `${names[0]} và ${names[1]} đang nhập…` : 'Nhiều người đang nhập…')

/** "vừa xong", "5 phút", "3 giờ", "2 ngày" hoặc ngày tháng. */
export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'vừa xong'
  if (s < 3600) return `${Math.floor(s / 60)} phút`
  if (s < 86400) return `${Math.floor(s / 3600)} giờ`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} ngày`
  return new Date(iso).toLocaleDateString('vi-VN')
}
