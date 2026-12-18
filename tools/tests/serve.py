import http.server, functools, sys, socketserver
d, port = sys.argv[1], int(sys.argv[2])
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
socketserver.TCPServer.allow_reuse_address=True
http.server.ThreadingHTTPServer(('127.0.0.1',port), functools.partial(H, directory=d)).serve_forever()
