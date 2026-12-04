-- Dữ liệu, không đổi cấu trúc: xóa mọi phiên đăng nhập (kèm các lần xác nhận lại gắn phiên đó, theo khóa ngoại
-- ON DELETE CASCADE). Phiên cũ mở bằng mã email không có mật khẩu để xác nhận lại, nên mọi người đăng nhập lại bằng
-- mật khẩu sau khi triển khai (spec 6.10).
DELETE FROM "sessions";
