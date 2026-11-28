"""Descarga PDF del backend empaquetado; solo cuentas y registros temporales de CI."""
import json
import urllib.error
import urllib.request
import uuid

def verificar_pdf(sql, http, token, cuentas, base_url):
    propietario, familia, cuidador, ajeno = cuentas[:4]
    mascotas = sql(f"SELECT id_mascota FROM mascota WHERE propietario_id='{propietario}' ORDER BY id_mascota LIMIT 2").splitlines()
    mascota, vacia = mascotas
    vinculos = [str(uuid.uuid4()), str(uuid.uuid4())]
    evento = None
    def pedir(actor, metodo, ruta, esperado=200, cuerpo=None):
        codigo, datos = http(ruta, token(actor, actor+"@example.test"), metodo, cuerpo)
        assert codigo == esperado, (metodo, ruta, codigo, datos)
        return datos
    def descargar(credencial, id_, esperado=200):
        req=urllib.request.Request(base_url+f"/mascotas/{id_}/historial-clinico/pdf",
            headers={"Authorization":"Bearer "+credencial})
        try: respuesta=urllib.request.urlopen(req,timeout=15)
        except urllib.error.HTTPError as error: respuesta=error
        with respuesta:
            cuerpo=respuesta.read()
            assert respuesta.code==esperado,(respuesta.code,esperado)
            if esperado==200:
                assert respuesta.headers.get_content_type()=="application/pdf"
                assert respuesta.headers["Content-Disposition"]==f'attachment; filename="historial-clinico-{id_}.pdf"'
                assert "no-store" in respuesta.headers["Cache-Control"]
                assert int(respuesta.headers["Content-Length"])==len(cuerpo)
                assert cuerpo.startswith(b"%PDF-") and cuerpo.rstrip().endswith(b"%%EOF")
            else:
                assert respuesta.headers.get_content_type()=="application/json"
                return json.loads(cuerpo)
    def snapshot():
        return sql(f"""SELECT jsonb_build_object('mascota',to_jsonb(m),'eventos',
            (SELECT jsonb_agg(to_jsonb(e) ORDER BY id_evento) FROM evento_clinico e
             WHERE e.mascota_id=m.id_mascota))::text FROM mascota m WHERE id_mascota='{mascota}'""")
    try:
        for id_, actor, perfil in zip(vinculos,(familia,cuidador),("Familia","Cuidador")):
            sql(f"""INSERT INTO acceso_compartido(id_acceso,propietario_id,invitado_id,perfil)
                VALUES('{id_}','{propietario}','{actor}','{perfil}')""")
        datos=pedir(propietario,"POST",f"/mascotas/{mascota}/eventos-clinicos",201,
            {"tipo":"VACUNA","fecha":"2024-01-01T15:00:00Z","nombre":"Exportación PDF CI","observaciones":"Revisión clínica"})
        evento=datos["idEvento"]
        antes=snapshot()
        for actor in (propietario,familia,cuidador):
            descargar(token(actor,actor+"@example.test"),mascota)
        credencial=token(cuidador,cuidador+"@example.test")
        descargar(credencial,mascota)
        assert snapshot()==antes
        metadata=json.loads(sql(f"""SELECT valor_nuevo FROM evento_auditoria_pendiente WHERE actor_id='{propietario}'
            AND tipo_accion='EXPORT' AND id_entidad='{mascota}' ORDER BY fecha_evento DESC LIMIT 1"""))
        assert set(metadata)=={"generadoEn","cantidadEventos"} and metadata["cantidadEventos"]==1
        error=descargar(token(propietario,propietario+"@example.test"),vacia,409)
        assert error["codigo"]=="HISTORIAL_SIN_REGISTROS"
        descargar(token(ajeno,ajeno+"@example.test"),mascota,403)
        pedir(propietario,"DELETE",f"/cuidado-compartido/accesos/{vinculos[1]}")
        descargar(credencial,mascota,403)
        return {"descarga_binaria":True,"cabeceras_y_nombre":True,"permisos_compartidos":True,
                "revocacion_mismo_jwt":True,"historial_vacio_409":True,"sin_cambios_clinicos":True,
                "auditoria_solo_metadatos":True}
    finally:
        if evento:
            sql(f"DELETE FROM evento_clinico WHERE id_evento='{evento}'")
        for id_ in vinculos:
            sql(f"DELETE FROM acceso_compartido WHERE id_acceso='{id_}'")

