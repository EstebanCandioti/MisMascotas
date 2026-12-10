"""QA-CLI-01: HTTP real y permisos de historial en recursos Docker exclusivos.

Reutiliza el entorno aislado de QA-MAS-01. No ejecuta sus escenarios de mascotas.
Desde frontend-web: python -B scripts/verificar-historial-aislado.py
"""
import argparse
from datetime import datetime, timedelta, timezone
import importlib.util
from pathlib import Path
import uuid

ruta = Path(__file__).with_name("verificar-mascotas-aislado.py")
especificacion = importlib.util.spec_from_file_location("entorno_qa_aislado", ruta)
entorno = importlib.util.module_from_spec(especificacion)
especificacion.loader.exec_module(entorno)

EJEMPLOS = [
    {"tipo": "PESO", "fecha": "2026-12-01T02:30:00Z", "valorPeso": 8.5},
    {"tipo": "VACUNA", "fecha": "2026-11-30T03:15:00Z", "nombre": "Antirrábica QA", "observaciones": "Lote QA"},
    {"tipo": "CONSULTA_VETERINARIA", "fecha": "2026-11-30T15:00:00Z", "motivo": "Control QA", "diagnostico": "Sin novedades", "observaciones": "Seguimiento QA"},
]


def verificar_historial(http, alta, aprobar, cuentas, fijar_fase):
    fijar_fase("preparacion-clinica")
    mascota = alta("free", "Luna clínica QA")
    otra = alta("free", "Otra mascota QA")
    mascota_id = mascota["idMascota"]
    listado = "/mascotas/" + mascota_id + "/eventos-clinicos"
    for actor, perfil in [("familia", "Familia"), ("cuidador", "Cuidador")]:
        invitacion = http("free", "/cuidado-compartido/invitaciones", "POST", {"emailInvitado": cuentas[actor]["email"], "perfil": perfil}, 201)
        http(actor, "/cuidado-compartido/invitaciones/" + invitacion["idInvitacion"] + "/aceptar", "POST")
    ajeno_a_la_ficha = http("free", "/mascotas/" + otra["idMascota"] + "/eventos-clinicos", "POST",
        {"tipo": "VACUNA", "fecha": "2026-11-30T15:00:00Z", "nombre": "Fuera de esta mascota"}, 201)
    creados = []

    def estado():
        return {e["idEvento"]: e for e in http("free", listado)}

    def comprobar(evento, pedido, actor):
        uuid.UUID(evento["idEvento"])
        assert evento["mascotaId"] == mascota_id
        assert evento["registradoPorId"] == cuentas[actor]["id"]
        assert evento["registradoPorNombre"]
        for campo, valor in pedido.items():
            if campo == "fecha":
                assert datetime.fromisoformat(evento[campo]) == datetime.fromisoformat(valor)
                assert datetime.fromisoformat(evento[campo]).astimezone(timezone(timedelta(hours=-3))).date().isoformat() == "2026-11-30"
            else:
                assert evento[campo] == valor, "Campo clínico perdido: " + campo
        detalle = http(actor, "/eventos-clinicos/" + evento["idEvento"])
        # Solo creadoEn admite la precisión de persistencia PostgreSQL.
        assert {k:v for k,v in detalle.items() if k != "creadoEn"} == {k:v for k,v in evento.items() if k != "creadoEn"}
        assert abs(datetime.fromisoformat(detalle["creadoEn"]) - datetime.fromisoformat(evento["creadoEn"])) <= timedelta(microseconds=1)
        return detalle

    for actor, caso in [("free", "R01"), ("familia", "R02")]:
        fijar_fase(caso)
        for ejemplo in EJEMPLOS:
            pedido = {"mascotaId": mascota_id, **ejemplo}
            evento = http(actor, listado, "POST", pedido, 201)
            detalle = comprobar(evento, pedido, actor)
            assert detalle in http(actor, listado)
            creados.append(detalle)
        assert ajeno_a_la_ficha["idEvento"] not in estado()
        aprobar(caso)

    fijar_fase("R03")
    for actor in ["free", "familia", "cuidador"]:
        assert {e["idEvento"] for e in http(actor, listado)} == {e["idEvento"] for e in creados}
        for ejemplo in EJEMPLOS:
            filtrados = http(actor, listado + "?tipo=" + ejemplo["tipo"])
            assert len(filtrados) == 2
            assert all(e["tipo"] == ejemplo["tipo"] and e["mascotaId"] == mascota_id for e in filtrados)
            for e in filtrados:
                assert http(actor, "/eventos-clinicos/" + e["idEvento"]) == e
    aprobar("R03")

    fijar_fase("R04")
    anterior = estado()
    for ejemplo in EJEMPLOS:
        error = http("cuidador", listado, "POST", {"mascotaId": mascota_id, **ejemplo}, 403)
        assert error["codigo"] == "ACCESO_DENEGADO" and error["mensaje"]
        assert estado() == anterior
    objetivo = next(e for e in creados if e["tipo"] == "VACUNA")
    ruta_evento = "/eventos-clinicos/" + objetivo["idEvento"]
    for metodo, pedido in [("PUT", {"mascotaId": mascota_id, **EJEMPLOS[1], "nombre": "Cambio rechazado"}), ("DELETE", None)]:
        error = http("cuidador", ruta_evento, metodo, pedido, 403)
        assert error["codigo"] == "ACCESO_DENEGADO" and error["mensaje"]
        assert estado() == anterior
        assert http("free", ruta_evento) == objetivo
    aprobar("R04")

    fijar_fase("R05")
    for peso in [0.01, 300]:
        pedido = {"tipo": "PESO", "fecha": "2026-11-30T15:00:00Z", "valorPeso": peso}
        comprobar(http("free", listado, "POST", pedido, 201), pedido, "free")
    for peso in [0, -1, 300.01]:
        anterior = estado()
        error = http("free", listado, "POST", {"tipo": "PESO", "fecha": "2026-11-30T15:00:00Z", "valorPeso": peso}, 400)
        assert error["codigo"] == "ERROR_VALIDACION" and error["mensaje"]
        assert estado() == anterior
    aprobar("R05")

    fijar_fase("R06")
    invalidos = [{k:v for k,v in ejemplo.items() if k != "fecha"} for ejemplo in EJEMPLOS]
    invalidos += [{"tipo": "VACUNA", "fecha": EJEMPLOS[1]["fecha"]}, {"tipo": "CONSULTA_VETERINARIA", "fecha": EJEMPLOS[2]["fecha"]}]
    for pedido in invalidos:
        anterior = estado()
        error = http("free", listado, "POST", pedido, 400)
        assert error["codigo"] == "ERROR_VALIDACION" and error["mensaje"]
        assert estado() == anterior
    aprobar("R06")

    fijar_fase("R07")
    for actor in ["free", "familia"]:
        creado = http(actor, listado, "POST", {"mascotaId": mascota_id, **EJEMPLOS[1]}, 201)
        ruta_evento = "/eventos-clinicos/" + creado["idEvento"]
        pedido = {"mascotaId": mascota_id, **EJEMPLOS[1], "nombre": "Vacuna editada QA"}
        comprobar(http(actor, ruta_evento, "PUT", pedido), pedido, actor)
        anterior = estado()
        assert http(actor, ruta_evento, "DELETE", esperado=204) is None
        assert estado() == {k:v for k,v in anterior.items() if k != creado["idEvento"]}
        assert http(actor, ruta_evento, esperado=404)["codigo"] == "RECURSO_NO_ENCONTRADO"
    aprobar("R07")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--imagen-backend", default="mismascotas-backend:local-" + entorno.REFERENCIA)
    parser.add_argument("--imagen-db", default="mismascotas-db-qa:local-" + entorno.REFERENCIA)
    parser.add_argument("--salida", default=".vitest/qa-cli-aislado")
    opciones = parser.parse_args()
    opciones.ticket = "QA-CLI-01"
    informe = entorno.verificar(opciones, verificar_historial)
    print(f"QA-CLI-01: {len(informe['casos'])}/7 casos HTTP reales aprobados", flush=True)
