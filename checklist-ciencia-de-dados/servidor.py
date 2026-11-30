"""Serve o checklist e grava seu progresso no arquivo index.json."""
import json
import os
import tempfile
import webbrowser
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

PASTA = Path(__file__).resolve().parent
BANCO = PASTA / "index.json"
PREFIXO = "const trilhas = "
CATALOGO = (PASTA / "catalogo.js").read_text(encoding="utf-8").strip()
TRILHAS = json.loads(CATALOGO.removeprefix(PREFIXO).removesuffix(";"))
IDS = {item["id"] for trilha in TRILHAS for item in trilha["items"]}
ARQUIVOS = {
    "/": ("index.html", "text/html"),
    "/index.html": ("index.html", "text/html"),
    "/app.js": ("app.js", "text/javascript"),
    "/catalogo.js": ("catalogo.js", "text/javascript"),
    "/index.json": ("index.json", "application/json"),
}


class Checklist(BaseHTTPRequestHandler):
    def responder(self, conteudo, tipo):
        self.send_response(200)
        self.send_header("Content-Type", f"{tipo}; charset=utf-8")
        self.send_header("Content-Length", str(len(conteudo)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(conteudo)

    def do_GET(self):
        destino = ARQUIVOS.get(self.path)
        if destino is None:
            self.send_error(404)
            return
        nome, tipo = destino
        try:
            conteudo = (PASTA / nome).read_bytes()
        except OSError:
            self.send_error(500, "Arquivo indisponivel")
            return
        self.responder(conteudo, tipo)

    def do_POST(self):
        if self.path != "/progresso":
            self.send_error(404)
            return
        try:
            tamanho = int(self.headers.get("Content-Length", "0"))
            if not 0 < tamanho <= 2048 or self.headers.get_content_type() != "application/json":
                raise ValueError()
            dados = json.loads(self.rfile.read(tamanho))
            item = dados["id"]
            concluido = dados["concluido"]
            if item not in IDS or type(concluido) is not bool:
                raise ValueError()
        except (ValueError, KeyError, TypeError):
            self.send_error(400, "Marcacao invalida")
            return

        temporario = None
        try:
            estado = json.loads(BANCO.read_text(encoding="utf-8"))
            atuais = estado["concluidos"]
            if (item in atuais) != concluido:
                agora = datetime.now(timezone.utc).isoformat()
                if concluido:
                    atuais[item] = agora
                else:
                    atuais.pop(item)
                estado["historico"].append({"id": item, "concluido": concluido, "data": agora})
                with tempfile.NamedTemporaryFile(dir=PASTA, delete=False) as arquivo:
                    temporario = Path(arquivo.name)
                    arquivo.write((json.dumps(estado, ensure_ascii=False, indent=2) + "\n").encode())
                    arquivo.flush()
                    os.fsync(arquivo.fileno())
                temporario.replace(BANCO)
            self.responder(json.dumps(estado, ensure_ascii=False).encode(), "application/json")
        except (OSError, ValueError, KeyError, TypeError):
            self.send_error(500, "Falha ao salvar o progresso")
        finally:
            if temporario is not None:
                temporario.unlink(missing_ok=True)


if __name__ == "__main__":
    with HTTPServer(("127.0.0.1", 0), Checklist) as servidor:
        endereco = f"http://127.0.0.1:{servidor.server_port}/"
        print(f"Checklist disponível em {endereco}", flush=True)
        print("Mantenha esta janela aberta durante o estudo. Ctrl+C encerra.", flush=True)
        try:
            webbrowser.open(endereco)
            servidor.serve_forever()
        except KeyboardInterrupt:
            pass
