"""QA-MAS-01 por HTTP real en Docker aislado. Solo biblioteca estándar de Python.

Ejecutar desde frontend-web: python scripts/verificar-mascotas-aislado.py
No usa el backend habitual, credenciales locales ni servicios de pagos reales.
"""
import argparse
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import secrets
import subprocess
import time
import urllib.error
import urllib.request
import uuid

REFERENCIA = "f0503a4e41bf105a884c4205d014cad6e6132c2f"
ETIQUETA = "ar.mismascotas.qa-mas-01"


def ejecutar(*argumentos, entrada=None):
    resultado = subprocess.run(argumentos, input=entrada, capture_output=True, text=True, encoding="utf-8")
    if resultado.returncode:
        raise RuntimeError(f"Falló {argumentos[0]} {argumentos[1]}: {resultado.stderr[-1000:]}")
    return resultado.stdout.strip()


def esperar(consulta, segundos, descripcion):
    limite = time.monotonic() + segundos
    while time.monotonic() < limite:
        try:
            if consulta():
                return
        except (OSError, ValueError, RuntimeError):
            pass
        time.sleep(0.5)
    raise RuntimeError("No quedó disponible: " + descripcion)


def verificar(opciones, ejecutar_casos=None):
    identificador = uuid.uuid4().hex[:12]
    ticket = getattr(opciones, "ticket", "QA-MAS-01")
    prefijo = ticket.lower() + "-" + identificador
    nombres = {rol: prefijo + "-" + rol for rol in ["db", "backend", "mailpit", "datos"]}
    informe = {"ticket": ticket, "ejecucion": identificador, "fechaUTC": datetime.now(timezone.utc).isoformat(),
        "tipo": "HTTP real, Docker y PostgreSQL aislados; complementa las pruebas UI de Vitest",
        "webCommit": ejecutar("git", "rev-parse", "HEAD"),
        "webCambiosLocales": ejecutar("git", "status", "--short").splitlines(),
        "casos": [], "solicitudes": [], "limpieza": False}
    carpeta = Path(opciones.salida).resolve() / identificador
    carpeta.mkdir(parents=True, exist_ok=False)
    activos = []
    fase = "preparacion"
    cuentas = {}
    base = correo = ""
    entorno_inicial = ejecutar("docker", "ps", "--format", "{{.ID}}|{{.Names}}|{{.Status}}")
    informe["contenedoresPrevios"] = entorno_inicial.splitlines()

    def sql(consulta):
        return ejecutar("docker", "exec", "-i", nombres["db"], "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
            "-U", "qa_ci", "-d", "qa_imagen", entrada=consulta)

    def recurso(tipo, nombre, *argumentos):
        ejecutar("docker", tipo, "create", "--label", ETIQUETA + "=" + identificador, *argumentos, nombre)
        activos.append((tipo, nombre))

    def iniciar(rol, imagen, argumentos, comando=()):
        ejecutar("docker", "run", "-d", "--name", nombres[rol], "--network", prefijo,
            "--label", ETIQUETA + "=" + identificador, *argumentos, imagen, *comando)
        activos.append(("container", nombres[rol]))

    def puerto(rol, interno):
        return ejecutar("docker", "port", nombres[rol], interno).rsplit(":", 1)[1]

    def leer(url):
        with urllib.request.urlopen(url, timeout=5) as respuesta:
            return json.load(respuesta)

    def http(actor, ruta, metodo="GET", pedido=None, esperado=200):
        cabeceras = {"Accept": "application/json", "Content-Type": "application/json"}
        if actor:
            cabeceras["Authorization"] = "Bearer " + cuentas[actor]["token"]
        solicitud = urllib.request.Request(base + ruta, method=metodo, headers=cabeceras,
            data=None if pedido is None else json.dumps(pedido).encode())
        try:
            respuesta = urllib.request.urlopen(solicitud, timeout=20)
        except urllib.error.HTTPError as error:
            respuesta = error
        with respuesta:
            contenido = respuesta.read()
            datos = json.loads(contenido) if contenido else None
            estado = respuesta.status
        # Autenticación saneada: no guardar contraseñas, preautenticación, 2FA ni tokens.
        traza = {"caso": fase, "actor": actor, "metodo": metodo, "ruta": ruta, "esperado": esperado, "obtenido": estado}
        if not ruta.startswith("/auth/"):
            traza.update(pedido=pedido, respuesta=datos)
        informe["solicitudes"].append(traza)
        assert estado == esperado, f"{fase}: {metodo} {ruta}: esperado {esperado}, obtenido {estado}, codigo={datos.get('codigo') if isinstance(datos, dict) else None}"
        return datos

    def registrar(rol):
        email = f"{rol}-{identificador}@qa-mas.test"
        pre = http(None, "/auth/register", "POST", {"nombre": "QA MAS " + rol, "email": email, "password": secrets.token_hex(12) + "A1"})
        cuentas[rol] = {"email": email, "token": pre["token"]}
        codigo = None
        def buscar_codigo():
            nonlocal codigo
            for mensaje in leer(correo + "/api/v1/messages?limit=100")["messages"]:
                if email not in [destino["Address"] for destino in mensaje.get("To", [])]:
                    continue
                detalle = leer(correo + "/api/v1/message/" + mensaje["ID"])
                coincidencia = re.search(r"(?<!\d)(\d{6})(?!\d)", detalle.get("Text", ""))
                if coincidencia:
                    codigo = coincidencia.group(1)
                    return True
            return False
        esperar(buscar_codigo, 25, "correo 2FA de " + rol)
        sesion = http(rol, "/auth/verificar-codigo", "POST", {"codigo": codigo})
        cuentas[rol]["token"] = sesion["accessToken"]
        perfil = http(rol, "/usuario/me")
        cuentas[rol]["id"] = perfil["idUsuario"]

    def aprobar(caso):
        informe["casos"].append({"id": caso, "resultado": "aprobado"})
        print(caso + ": aprobado", flush=True)

    def alta(actor, nombre, **datos):
        return http(actor, "/mascotas", "POST", {"nombre": nombre, "especie": "Perro", "fechaAproximada": False, **datos}, 201)

    def misma_mascota(actual, esperada):
        # PostgreSQL redondea Instant a microsegundos. Los demás campos son exactos.
        assert set(actual) == set(esperada), "Cambió la forma del DTO"
        assert {k: v for k, v in actual.items() if k != "creadoEn"} == {k: v for k, v in esperada.items() if k != "creadoEn"}, "Cambió un campo de la mascota"
        assert abs(datetime.fromisoformat(actual["creadoEn"]) - datetime.fromisoformat(esperada["creadoEn"])) <= timedelta(microseconds=1), "Cambió la fecha de creación"

    def renombrar(actor, anterior, nombre):
        campos = ["nombre", "especie", "raza", "fechaNacimiento", "fechaAproximada", "edadValor", "edadUnidad", "pesoActual", "notas"]
        pedido = {campo: anterior[campo] for campo in campos}
        pedido["nombre"] = nombre
        ruta = "/mascotas/" + anterior["idMascota"]
        guardada = http(actor, ruta, "PUT", pedido)
        esperada = {**anterior, "nombre": nombre}
        misma_mascota(guardada, esperada)
        misma_mascota(http(actor, ruta), esperada)
        return guardada

    try:
        for rol, imagen in [("backend", opciones.imagen_backend), ("db", opciones.imagen_db), ("mailpit", "axllent/mailpit:v1.31.5")]:
            informe["imagen" + rol.capitalize()] = {"etiqueta": imagen, "id": ejecutar("docker", "image", "inspect", "--format", "{{.Id}}", imagen)}
        recurso("network", prefijo)
        recurso("volume", nombres["datos"])
        iniciar("db", opciones.imagen_db, ["--mount", "type=volume,src=" + nombres["datos"] + ",dst=/var/lib/postgresql/data",
            "--env", "POSTGRES_DB=qa_imagen", "--env", "POSTGRES_USER=qa_ci", "--env", "POSTGRES_PASSWORD=clave-ficticia-qa-aislado"])
        esperar(lambda: ejecutar("docker", "exec", nombres["db"], "sh", "-c", 'test "$(cat "$PGDATA/.mismascotas-qa-seed" 2>/dev/null)" = qa-base-v2 && pg_isready -h 127.0.0.1 -U qa_ci -d qa_imagen'), 75, "PostgreSQL aislado")
        iniciar("mailpit", "axllent/mailpit:v1.31.5", ["--publish", "127.0.0.1::8025"])
        correo = "http://127.0.0.1:" + puerto("mailpit", "8025/tcp")
        esperar(lambda: leer(correo + "/api/v1/messages"), 30, "Mailpit aislado")
        variables = {"DB_URL": "jdbc:postgresql://" + nombres["db"] + ":5432/qa_imagen", "DB_USERNAME": "qa_ci",
            "DB_PASSWORD": "clave-ficticia-qa-aislado", "JWT_SECRET": secrets.token_hex(40), "MAIL_HOST": nombres["mailpit"],
            "MAIL_PORT": "1025", "MAIL_SMTP_AUTH": "false", "MAIL_SMTP_STARTTLS_ENABLE": "false", "MAIL_SMTP_STARTTLS_REQUIRED": "false",
            "FLYWAY_ENABLED": "true", "MIGRACIONES_ADOPTAR_BASE_QA": "true", "MERCADOPAGO_BASE_URL": "http://127.0.0.1:9",
            "CUIDADO_COMPARTIDO_URL_INVITACIONES": "http://localhost:5173/cuidado-compartido"}
        argumentos = ["--publish", "127.0.0.1::8080"]
        for nombre, valor in variables.items():
            argumentos += ["--env", nombre + "=" + valor]
        iniciar("backend", opciones.imagen_backend, argumentos, ["--mercadopago.notificaciones.scheduler-habilitado=false", "--auditoria.pendientes.procesamiento-habilitado=false"])
        base = "http://127.0.0.1:" + puerto("backend", "8080/tcp")
        def disponible():
            try:
                urllib.request.urlopen(base + "/usuario/me", timeout=2)
            except urllib.error.HTTPError as error:
                return error.code == 401
            return False
        esperar(disponible, 90, "backend aislado")
        informe["apiTemporal"] = base
        informe["migraciones"] = sql("SELECT version || ':' || success FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank").splitlines()
        print("Entorno aislado listo; registrando cuentas por HTTP y 2FA real en Mailpit", flush=True)
        for rol in ["free", "premium", "familia", "cuidador", *getattr(opciones, "cuentas_extra", [])]:
            registrar(rol)
        # Preparación exclusiva de la cuenta temporal: Premium manual, sin pagos externos.
        sql(f"UPDATE usuario SET es_premium=true WHERE id_usuario='{cuentas['premium']['id']}';")
        assert http("premium", "/usuario/me")["esPremium"] is True
        informe["cuentas"] = {rol: {"idUsuario": datos["id"], "email": datos["email"]} for rol, datos in cuentas.items()}

        if ejecutar_casos is not None:
            def fijar_fase(caso):
                nonlocal fase
                fase = caso
            if getattr(opciones, "preparacion_sql", False):
                # Solo la base creada por esta ejecución; permite preparar estados QA no públicos.
                ejecutar_casos(http, alta, aprobar, cuentas, fijar_fase, sql)
            else:
                ejecutar_casos(http, alta, aprobar, cuentas, fijar_fase)
            informe["resultado"] = "aprobado"
            return informe

        fase = "Q01"
        creada = alta("free", "Luna CRUD QA")
        ruta = "/mascotas/" + creada["idMascota"]
        assert creada["propietarioId"] == cuentas["free"]["id"]
        consultada = http("free", ruta)
        misma_mascota(consultada, creada)
        creada = consultada
        assert creada in http("free", "/mascotas")
        actualizada = renombrar("free", creada, "Luna renombrada QA")
        assert actualizada in http("free", "/mascotas")
        assert http("free", ruta, "DELETE", esperado=204) is None
        assert all(m["idMascota"] != creada["idMascota"] for m in http("free", "/mascotas"))
        assert http("free", ruta, esperado=404)["codigo"] == "RECURSO_NO_ENCONTRADO"
        aprobar(fase)

        fase = "Q02"
        completa = alta("premium", "Nacimiento QA", raza="Mestizo", fechaNacimiento="2021-03-14", fechaAproximada=True,
            pesoActual=12.25, notas="Notas QA\nSegunda línea", cambioImagen={"tipo": "foto", "url": "https://imagenes.example.test/qa-mas.jpg"})
        renombrar("premium", completa, "Nacimiento renombrado QA")
        aprobar(fase)
        fase = "Q03"
        aproximada = alta("premium", "Edad QA", edadValor=3, edadUnidad="anios", fechaAproximada=True,
            raza="Mestizo", pesoActual=9.5, notas="Edad aproximada QA", cambioImagen={"tipo": "avatar", "avatarId": "gato-gris"})
        renombrar("premium", aproximada, "Edad renombrada QA")
        aprobar(fase)

        fase = "Q04"
        propias = [alta("free", "Free QA " + str(n)) for n in range(1, 6)]
        anteriores = http("free", "/mascotas")
        assert len(anteriores) == 5
        error = http("free", "/mascotas", "POST", {"nombre": "Sexta rechazada", "especie": "Perro", "fechaAproximada": False}, 409)
        assert error["codigo"] == "LIMITE_MASCOTAS_ALCANZADO" and error["mensaje"]
        assert http("free", "/mascotas") == anteriores
        aprobar(fase)

        fase = "Q06"
        eliminada = propias[0]["idMascota"]
        http("free", "/mascotas/" + eliminada, "DELETE", esperado=204)
        reemplazo = alta("free", "Reemplazo Free QA")
        reemplazo = http("free", "/mascotas/" + reemplazo["idMascota"])
        visibles = http("free", "/mascotas")
        assert len(visibles) == 5 and reemplazo in visibles and all(p["idMascota"] != eliminada for p in visibles)
        http("free", "/mascotas/" + eliminada, esperado=404)
        aprobar(fase)

        fase = "Q07"
        for n in range(3, 7):
            alta("premium", "Premium QA " + str(n))
        compartidas = http("premium", "/mascotas")
        assert len(compartidas) == 6
        aprobar(fase)
        fase = "vinculos"
        for rol, perfil in [("familia", "Familia"), ("cuidador", "Cuidador")]:
            invitacion = http("premium", "/cuidado-compartido/invitaciones", "POST", {"emailInvitado": cuentas[rol]["email"], "perfil": perfil}, 201)
            aceptada = http(rol, "/cuidado-compartido/invitaciones/" + invitacion["idInvitacion"] + "/aceptar", "POST")
            assert aceptada["acceso"]["perfil"] == perfil

        fase = "Q05"
        for n in range(1, 5):
            alta("familia", "Propia invitado QA " + str(n))
        visibles = http("familia", "/mascotas")
        assert len(visibles) == 10
        quinta = alta("familia", "Quinta propia con compartidas")
        quinta = http("familia", "/mascotas/" + quinta["idMascota"])
        visibles = http("familia", "/mascotas")
        assert len(visibles) == 11 and quinta in visibles
        assert sum(m["propietarioId"] == cuentas["familia"]["id"] for m in visibles) == 5
        error = http("familia", "/mascotas", "POST", {"nombre": "Sexta propia invitado", "especie": "Perro", "fechaAproximada": False}, 409)
        assert error["codigo"] == "LIMITE_MASCOTAS_ALCANZADO"
        assert http("familia", "/mascotas") == visibles
        aprobar(fase)

        objetivo = compartidas[0]
        ruta = "/mascotas/" + objetivo["idMascota"]
        for rol, caso in [("familia", "Q08"), ("cuidador", "Q09")]:
            fase = caso
            visibles = http(rol, "/mascotas")
            assert {p["idMascota"] for p in compartidas}.issubset({p["idMascota"] for p in visibles})
            assert http(rol, ruta) == objetivo
            assert objetivo["propietarioId"] == cuentas["premium"]["id"] != cuentas[rol]["id"]
            pedido = {k: objetivo[k] for k in ["nombre", "especie", "raza", "fechaNacimiento", "fechaAproximada", "edadValor", "edadUnidad", "pesoActual", "notas"]}
            pedido["nombre"] = "Cambio no autorizado QA"
            for metodo, cuerpo in [("PUT", pedido), ("DELETE", None)]:
                error = http(rol, ruta, metodo, cuerpo, 403)
                assert error["codigo"] == "ACCESO_DENEGADO"
                assert http("premium", ruta) == objetivo
            aprobar(fase)
        informe["resultado"] = "aprobado"
    except Exception as error:
        informe["resultado"] = "fallido"
        informe["fallo"] = {"fase": fase, "tipo": type(error).__name__, "mensaje": str(error)}
        raise
    finally:
        errores = []
        for tipo, nombre in reversed(activos):
            try:
                etiquetas = json.loads(ejecutar("docker", tipo, "inspect", "--format", "{{json .Labels}}" if tipo != "container" else "{{json .Config.Labels}}", nombre))
                if etiquetas.get(ETIQUETA) != identificador:
                    raise RuntimeError("Etiqueta ajena; se conserva el recurso " + nombre)
                argumentos = ["docker", tipo, "rm"]
                if tipo == "container":
                    argumentos.append("--force")
                ejecutar(*argumentos, nombre)
            except Exception as error:
                errores.append(str(error))
        actuales = ejecutar("docker", "ps", "--format", "{{.ID}}|{{.Names}}")
        informe["contenedoresPreviosConservados"] = all("|".join(linea.split("|")[:2]) in actuales.splitlines() for linea in entorno_inicial.splitlines())
        informe["erroresLimpieza"] = errores
        informe["limpieza"] = not errores
        (carpeta / "resultado.json").write_text(json.dumps(informe, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("Evidencia saneada: " + str(carpeta / "resultado.json"), flush=True)
        print("Limpieza: " + ("completa" if not errores else "requiere revisión"), flush=True)
        if errores or not informe["contenedoresPreviosConservados"]:
            raise RuntimeError("Revisar aislamiento o limpieza en el informe")
    return informe


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--imagen-backend", default="mismascotas-backend:local-" + REFERENCIA)
    parser.add_argument("--imagen-db", default="mismascotas-db-qa:local-" + REFERENCIA)
    parser.add_argument("--salida", default=".vitest/qa-mas-aislado")
    opciones = parser.parse_args()
    informe = verificar(opciones)
    print(f"QA-MAS-01: {len(informe['casos'])}/9 casos HTTP reales aprobados", flush=True)
