import http.server
import socketserver
import os
import sys

class AudioStreamRequestHandler(http.server.SimpleHTTPRequestHandler):
    # 基础流式传输块大小 (8KB)
    BASE_CHUNK_SIZE = 8192
    # 最大块大小 (64KB)
    MAX_CHUNK_SIZE = 65536
    # 最小块大小 (4KB)
    MIN_CHUNK_SIZE = 4096
    # 缓冲区大小 (1MB)
    BUFFER_SIZE = 1048576

    def do_GET(self):
        # Handle Vite client request
        if self.path == '/@vite/client':
            self.send_response(200)
            self.send_header('Content-type', 'application/javascript')
            self.end_headers()
            self.wfile.write(b'// Empty Vite client response')
            return
        
        # 只处理音频文件
        if not self.path.endswith('.mp3'):
            # 对于非音频文件，使用默认处理
            super().do_GET()
            return

        path = self.translate_path(self.path)
        try:
            with open(path, 'rb') as f:
                fs = os.fstat(f.fileno())
                file_size = fs[6]
                ctype = 'audio/mpeg'

                # 处理Range请求
                start = 0
                end = file_size - 1

                if 'Range' in self.headers:
                    ranges = self.headers['Range'].split('=')[1]
                    start_str, end_str = ranges.split('-')
                    start = int(start_str) if start_str else 0
                    end = int(end_str) if end_str else file_size - 1

                    if start >= file_size:
                        self.send_error(416, "Requested Range Not Satisfiable")
                        return

                    if end >= file_size:
                        end = file_size - 1

                    # 发送部分内容响应
                    self.send_response(206)
                    self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
                    self.send_header("Content-Length", str(end - start + 1))
                else:
                    # 发送完整内容响应
                    self.send_response(200)
                    self.send_header("Content-Length", str(file_size))

                # 发送通用头信息
                self.send_header("Content-type", ctype)
                self.send_header("Last-Modified", self.date_time_string(fs.st_mtime))
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()

                # 定位到起始位置
                f.seek(start)

                # 确定自适应块大小
                file_size = end - start + 1
                # 根据文件大小调整块大小
                if file_size < 10 * 1024 * 1024:  # 小于10MB
                    optimal_chunk_size = self.BASE_CHUNK_SIZE
                elif file_size < 50 * 1024 * 1024:  # 10MB-50MB
                    optimal_chunk_size = min(self.MAX_CHUNK_SIZE // 2, max(int(file_size / 1000), self.BASE_CHUNK_SIZE))
                else:  # 大于50MB
                    optimal_chunk_size = min(self.MAX_CHUNK_SIZE, max(int(file_size / 2000), self.BASE_CHUNK_SIZE))

                # 确保块大小在有效范围内
                optimal_chunk_size = max(self.MIN_CHUNK_SIZE, min(optimal_chunk_size, self.MAX_CHUNK_SIZE))
                print(f"使用自适应块大小: {optimal_chunk_size} 字节")

                # 流式发送内容
                bytes_sent = 0
                remaining = file_size
                buffer = bytearray()

                while bytes_sent < remaining:
                    # 计算本次读取的块大小
                    chunk_size = min(optimal_chunk_size, remaining - bytes_sent)

                    # 读取数据到缓冲区
                    chunk = f.read(chunk_size)
                    if not chunk:
                        break

                    buffer.extend(chunk)

                    # 当缓冲区达到一定大小时发送
                    if len(buffer) >= self.BUFFER_SIZE or bytes_sent + chunk_size >= remaining:
                        self.wfile.write(buffer)
                        self.wfile.flush()  # 确保数据立即发送
                        bytes_sent += len(buffer)
                        buffer.clear()

                    # 检查客户端是否关闭连接
                    if self.wfile.closed:
                        break

                # 发送剩余数据
                if buffer and not self.wfile.closed:
                    self.wfile.write(buffer)
                    self.wfile.flush()
                    bytes_sent += len(buffer)
        except OSError:
            self.send_error(404, "File not found")
            return

# 设置服务器
PORT = 8080
handler = AudioStreamRequestHandler

try:
    with socketserver.TCPServer(('', PORT), handler) as httpd:
        print(f"音频Range服务器运行在 http://localhost:{PORT}/")
        httpd.serve_forever()
except KeyboardInterrupt:
    print("服务器被用户停止")
    sys.exit(0)