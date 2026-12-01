// datos que vienen de datos.js (se llenan en cargarDatos)
let platos = [];
let menusDia = [];
let menuPlatos = [];
let feriados = [];
let pedidos = [];

let semanaEditando = ''; // lunes de la semana que se esta editando, ej: '2026-10-26'
let noDisponibles = new Set(); // platos que NO se ofrecen esa semana (ids)

let idAdmin = null; // usuario que crea los menus (el que inicio sesion)
const diasSemana = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

// selecciona los elementos que ya existen en el html
const cajaEstado = document.querySelector('#estado-admin');
const listaSemanas = document.querySelector('#lista-semanas');
const editor = document.querySelector('#editor');
const diasEditor = document.querySelector('#dias-editor');
const cajaError = document.querySelector('#error-admin');
const cajaExito = document.querySelector('#exito-admin');

// nombresLindos, formatearFecha, textoSemana, sumarDias y lunesDe estan en datos.js

// funcion que muestra un mensaje de estado (cargando, vacio o error)
function mostrarMensaje(texto, tipo) {
    cajaEstado.innerHTML = `<p class="mensaje ${tipo}">${texto}</p>`;
}

// funcion que trae los datos y dibuja la lista de semanas
async function cargarDatos() {
    mostrarMensaje('Cargando menús...', 'cargando'); // estado cargando, antes del await

    try {
        const usuario = await exigirSesion(true); // solo el usuario del restaurante (datos.js)
        if (usuario === null) {
            return; // no hay sesion: ya se fue al login
        }
        idAdmin = usuario.id;

        platos = await obtenerPlatos(); // las funciones obtener... estan en datos.js
        menusDia = await obtenerMenusDia();
        menuPlatos = await obtenerMenuPlatos();
        feriados = await obtenerFeriados();
        pedidos = await obtenerPedidos();

        cajaEstado.innerHTML = '';
        renderSemanas();
        renderPlatos();
    } catch (error) {
        console.error('No se pudieron cargar los menús:', error); // para el programador
        mostrarMensaje('No pudimos cargar los menús. Probá recargar la página.', 'error'); // estado error
    }
}

// ---------- consultas ----------

// lunes de cada semana que tiene menus (sin repetir, de la mas vieja a la mas nueva)
function semanasExistentes() {
    const semanas = [];
    for (const menu of menusDia) {
        if (!semanas.includes(lunesDe(menu.fecha))) {
            semanas.push(lunesDe(menu.fecha));
        }
    }
    return semanas.sort(); // las fechas 'AAAA-MM-DD' se ordenan bien como texto
}

// menus (MenuDia) de una semana
function menusDeLaSemana(lunes) {
    return menusDia.filter(menu => lunesDe(menu.fecha) === lunes);
}

// ids de los platos que se ofrecen en una semana (sin repetir)
function platosDeLaSemana(lunes) {
    const idsMenus = menusDeLaSemana(lunes).map(menu => menu.id);
    const ids = new Set();
    for (const mp of menuPlatos) {
        if (idsMenus.includes(mp.idMenuDia)) {
            ids.add(mp.idPlato);
        }
    }
    return ids;
}

// true si todos los menus de la semana estan publicados
function estaPublicada(lunes) {
    const menus = menusDeLaSemana(lunes);
    return menus.length > 0 && menus.filter(menu => menu.publicado).length === menus.length;
}

// true si algun empleado ya pidio para esa semana. Cuenta tambien los cancelados:
// sus lineas de pedido_dia siguen apuntando al menu (FK), asi que el menu no se puede borrar.
function tienePedidos(lunes) {
    return pedidos.find(pedido =>
        lunesDe(pedido.pedidoDias[0].fechaEntrega) === lunes
    ) !== undefined;
}

// true si ya paso el limite para publicar o cambiar ese menu (jueves 12 hs)
function limiteVencido(lunes) {
    return ahora() >= calcularLimiteMenu(lunes);
}

// true si la semana es de solo lectura
function estaBloqueada(lunes) {
    return tienePedidos(lunes) || limiteVencido(lunes);
}

// fechas con servicio de una semana: de lunes a viernes (y el sabado si ya tenia menu), sin feriados
function fechasConServicio(lunes) {
    const fechas = [];
    for (let i = 0; i < diasSemana.length; i++) {
        const fecha = sumarDias(lunes, i);
        const esSabado = i === 5;
        if (feriados.includes(fecha) || (esSabado && !menusDia.some(menu => menu.fecha === fecha))) {
            continue;
        }
        fechas.push(fecha);
    }
    return fechas;
}

// platos agrupados por categoria: { 'clásico': [..], 'liviano': [..] } (ya vienen alfabeticos)
function platosPorCategoria() {
    const grupos = {};
    for (const plato of platos) {
        if (grupos[plato.categoria] === undefined) {
            grupos[plato.categoria] = [];
        }
        grupos[plato.categoria].push(plato);
    }
    return grupos;
}

// ---------- dibujar ----------

// aviso para el admin: el menu de la semana que se esta pidiendo no esta publicado
function renderAviso() {
    const lunes = lunesSemanaQueViene();
    let html = '';
    if (!estaPublicada(lunes)) {
        if (limiteVencido(lunes)) {
            html = `<p class="aviso-menu vencido">El menú de la semana del ${textoSemana(lunes)} no se publicó a tiempo: esa semana no hay servicio.</p>`;
        } else {
            html = `<p class="aviso-menu">El menú de la semana del ${textoSemana(lunes)} todavía no está publicado. Tenés hasta el ${textoPlazo(calcularLimiteMenu(lunes))}, un día antes de que cierren los pedidos.</p>`;
        }
    }
    document.querySelector('#aviso-menu').innerHTML = html;
}

// arma la fila de una semana
function crearFilaSemana(lunes, etiqueta) {
    const publicada = estaPublicada(lunes);
    let estado = publicada ? 'Publicado' : 'Borrador';
    if (!publicada && limiteVencido(lunes)) {
        estado = 'No publicado'; // vencio el limite: ya no se puede publicar
    }
    let clase = 'semana-item';
    if (lunes === semanaEditando) {
        clase = clase + ' activa'; // la que se esta viendo
    }
    return `<article class="${clase}">
        <span class="fecha"><small class="etiqueta-semana">${etiqueta}</small>Semana del ${textoSemana(lunes)}</span>
        <span class="estado ${publicada ? 'estado-publicado' : 'estado-borrador'}">${estado}</span>
        <button type="button" class="btn-editar" data-semana="${lunes}">${estaBloqueada(lunes) ? 'Ver' : 'Editar'}</button>
    </article>`;
}

// lista de semanas: la anterior, la que se esta pidiendo y las proximas.
// Las mas viejas no se muestran: ya no se puede hacer nada con ellas.
function renderSemanas() {
    const enCurso = lunesSemanaQueViene();
    const anterior = sumarDias(enCurso, -7);
    const existentes = semanasExistentes();
    let html = '';

    if (existentes.includes(anterior)) {
        html = html + crearFilaSemana(anterior, 'Anterior · pedidos cerrados');
    }
    if (existentes.includes(enCurso)) {
        html = html + crearFilaSemana(enCurso, 'En curso · se está pidiendo');
    }
    for (const lunes of existentes) {
        if (lunes > enCurso) {
            html = html + crearFilaSemana(lunes, 'Próxima');
        }
    }

    if (html === '') {
        html = '<p class="mensaje vacio">No hay menús para mostrar. Creá el de una semana nueva.</p>'; // estado vacio
    }
    listaSemanas.innerHTML = html;
    renderAviso();
}

// abre el editor. Una semana guardada muestra sus platos; una nueva hereda la lista
// de no disponibles de la ultima semana guardada (como la asistencia).
function abrirEditor(lunes) {
    semanaEditando = lunes;
    noDisponibles = new Set();

    let base = lunes;
    if (menusDeLaSemana(lunes).length === 0) {
        base = semanasExistentes().filter(otra => otra < lunes).pop(); // la ultima anterior, o undefined
    }
    if (base !== undefined) {
        const ofrecidos = platosDeLaSemana(base);
        for (const plato of platos) {
            const nuncaUsado = !menuPlatos.some(mp => mp.idPlato === plato.id);
            if (!ofrecidos.has(plato.id) && !(base !== lunes && nuncaUsado)) {
                noDisponibles.add(plato.id); // un plato recien creado entra disponible en una semana nueva
            }
        }
    }
    limpiarMensajes();
    renderSemanas();
    renderEditor();
}

// dibuja la carta de la semana: todos los platos por categoria, se marcan los NO disponibles
function renderEditor() {
    const conPedidos = tienePedidos(semanaEditando);
    const bloqueada = estaBloqueada(semanaEditando);
    const existe = menusDeLaSemana(semanaEditando).length > 0;

    document.querySelector('#titulo-editor').textContent = `Semana del ${textoSemana(semanaEditando)}`;

    let estado = 'Semana nueva: todavía no está guardada. Trae los no disponibles de la última semana.';
    if (conPedidos) {
        estado = 'Esta semana ya tiene pedidos: el menú se puede ver pero no modificar.';
    } else if (bloqueada) {
        estado = `El límite para cambiar este menú era el ${textoPlazo(calcularLimiteMenu(semanaEditando))}.`;
    } else if (existe && estaPublicada(semanaEditando)) {
        estado = semanaEditando === lunesSemanaQueViene()
            ? 'Publicado: los empleados ya lo ven.'
            : 'Publicado: los empleados lo ven cuando les toque pedir esa semana.';
    } else if (existe) {
        estado = 'Borrador: los empleados todavía no lo ven.';
    }
    document.querySelector('#estado-editor').textContent = estado;

    // dias con servicio (y los feriados de la semana)
    const nombres = fechasConServicio(semanaEditando).map(fecha => `${nombresLindos[nombreDia(fecha)]} ${formatearFecha(fecha)}`);
    let textoDias = 'Vale para: ' + nombres.join(' · ');
    for (let i = 0; i < 5; i++) {
        const fecha = sumarDias(semanaEditando, i);
        if (feriados.includes(fecha)) {
            textoDias = textoDias + ` (${nombresLindos[nombreDia(fecha)]} ${formatearFecha(fecha)}: feriado, sin servicio)`;
        }
    }
    document.querySelector('#dias-servicio').textContent = textoDias;

    let html = '';
    const grupos = platosPorCategoria();
    for (const categoria of Object.keys(grupos).sort()) {
        let opciones = '';
        for (const plato of grupos[categoria]) {
            const marcado = noDisponibles.has(plato.id);
            opciones = opciones + `<label class="opcion-carta ${marcado ? 'no-disponible' : ''}">
                <span>${escaparHtml(plato.nombre)}</span>
                <span class="marca">${marcado ? 'No disponible' : 'Disponible'}</span>
                <input type="checkbox" value="${plato.id}" aria-label="${escaparHtml(plato.nombre)} no disponible" ${marcado ? 'checked' : ''} ${bloqueada ? 'disabled' : ''}>
            </label>`;
        }
        html = html + `<article class="card-dia"><h3>${escaparHtml(categoria)}</h3><hr>${opciones}</article>`;
    }
    diasEditor.innerHTML = html;
    document.querySelector('#resumen-carta').textContent =
        `${platos.length - noDisponibles.size} platos disponibles de ${platos.length}. Marcá solo los que no se pueden preparar esta semana.`;

    // si tiene pedidos o paso el limite, todo queda de solo lectura
    editor.classList.toggle('editor-bloqueado', bloqueada);
    document.querySelector('#btn-guardar').disabled = bloqueada;
    document.querySelector('#btn-publicar').disabled = bloqueada;
    editor.classList.remove('oculto');
}

// ---------- guardar ----------

// guarda los menus (MenuDia) y sus platos (MenuPlato) de la semana
async function guardarSemana(publicar) {
    limpiarMensajes();

    if (estaBloqueada(semanaEditando)) {
        renderEditor();
        mostrarError('El menú de esta semana ya no se puede modificar.');
        return;
    }

    // los platos que se ofrecen: todos menos los no disponibles
    const disponibles = platos.filter(plato => !noDisponibles.has(plato.id)).map(plato => plato.id);
    if (disponibles.length === 0) {
        mostrarError('Tiene que quedar al menos un plato disponible.');
        return;
    }

    // la misma carta para cada dia con servicio; los demas (feriados) van sin platos
    const conServicio = fechasConServicio(semanaEditando);
    if (conServicio.length === 0) {
        mostrarError('Esa semana no tiene días con servicio.');
        return;
    }
    const dias = [];
    for (let i = 0; i < diasSemana.length; i++) {
        const fecha = sumarDias(semanaEditando, i);
        dias.push({ fecha: fecha, idPlatos: conServicio.includes(fecha) ? disponibles : [] });
    }

    // el backend crea/actualiza/borra los menu_dia y sus menu_plato (PUT /api/menus/semana)
    try {
        await guardarSemanaMenus({
            lunes: semanaEditando,
            publicar: publicar,
            idUsuarioCreador: idAdmin,
            dias: dias
        });
        menusDia = await obtenerMenusDia(); // vuelve a leer de la base lo que quedo guardado
        menuPlatos = await obtenerMenuPlatos();
        renderPlatos(); // los platos que se acaban de publicar ya no se pueden borrar
    } catch (error) {
        mostrarError(error.message); // ej: 'Esta semana ya tiene pedidos: no se puede modificar.'
        return;
    }

    if (publicar) {
        mostrarExito(`Menú de la semana del ${textoSemana(semanaEditando)} publicado.`);
    } else {
        mostrarExito('Borrador guardado. Los empleados todavía no lo ven.');
    }
    renderSemanas();
    renderEditor();
}

// ---------- eventos ----------

// boton Editar / Ver de cada semana
listaSemanas.addEventListener('click', function (evento) {
    const boton = evento.target.closest('button[data-semana]');
    if (boton) {
        abrirEditor(boton.dataset.semana);
    }
});

// marcar o desmarcar un plato como no disponible
diasEditor.addEventListener('change', function (evento) {
    const idPlato = Number(evento.target.value); // Number porque value devuelve texto
    if (evento.target.checked) {
        noDisponibles.add(idPlato);
    } else {
        noDisponibles.delete(idPlato);
    }
    limpiarMensajes();
    renderEditor();
});

// crear una semana nueva: la proxima que todavia no tenga menu y se pueda publicar
document.querySelector('#btn-nueva-semana').addEventListener('click', function () {
    let lunes = lunesSemanaQueViene();
    while (semanasExistentes().includes(lunes) || limiteVencido(lunes)) {
        lunes = sumarDias(lunes, 7); // prueba con la siguiente
    }
    abrirEditor(lunes);
});

document.querySelector('#btn-guardar').addEventListener('click', function () {
    guardarSemana(false); // guarda como borrador
});

document.querySelector('#btn-publicar').addEventListener('click', function () {
    guardarSemana(true); // publica (CU013)
});

// ---------- catalogo de platos (tabla plato) ----------

const formPlato = document.querySelector('#form-plato');
const listaPlatos = document.querySelector('#lista-platos');
const errorPlato = document.querySelector('#error-plato');
const exitoPlato = document.querySelector('#exito-plato');
const inputImagen = document.querySelector('#plato-imagen');
const vistaPrevia = document.querySelector('#plato-vista-previa');
const MAX_IMAGEN = 2 * 1024 * 1024; // 2 MB, igual que spring.servlet.multipart.max-file-size

// ¿el plato ya estuvo en un menu publicado o alguien lo pidio? (el backend lo vuelve a controlar al borrar)
function platoPublicado(idPlato) {
    const publicados = menusDia.filter(menu => menu.publicado).map(menu => menu.id);
    return menuPlatos.some(mp => mp.idPlato === idPlato && publicados.includes(mp.idMenuDia)) ||
        pedidos.some(pedido => pedido.pedidoDias.some(pd => pd.idPlato === idPlato));
}

// arma la tarjeta de un plato del catalogo; los que no se publicaron tienen el boton Borrar
function crearItemPlato(plato) {
    let boton = '<span class="plato-usado" title="Ya se publicó en un menú: se puede marcar como no disponible">Publicado</span>';
    if (!platoPublicado(plato.id)) {
        boton = `<button type="button" class="btn-borrar-plato" data-plato="${plato.id}">Borrar</button>`;
    }
    return `<article class="plato-item">
            <img src="${escaparHtml(plato.imagen)}" alt="" onerror="this.onerror=null; this.src='assets/img/sin-imagen.svg'">
            <div class="plato-datos">
                <strong>${escaparHtml(plato.nombre)}</strong>
                <span class="plato-categoria">${escaparHtml(plato.categoria)}</span>
            </div>
            ${boton}
        </article>`;
}

// dibuja el catalogo agrupado por categoria
function renderPlatos() {
    let html = '';
    const grupos = platosPorCategoria();
    for (const categoria of Object.keys(grupos).sort()) {
        html = html + `<h3 class="titulo-categoria">${escaparHtml(categoria)}</h3>`;
        for (const plato of grupos[categoria]) {
            html = html + crearItemPlato(plato);
        }
    }
    listaPlatos.innerHTML = html;
}

// si el editor de una semana esta abierto, lo redibuja (para que aparezca o se vaya el plato)
function refrescarEditor() {
    if (!editor.classList.contains('oculto')) {
        renderEditor();
    }
}

function mostrarErrorPlato(mensaje) {
    errorPlato.textContent = mensaje;
    errorPlato.classList.add('visible');
}

function limpiarMensajesPlato() {
    errorPlato.textContent = '';
    errorPlato.classList.remove('visible');
    exitoPlato.textContent = '';
    exitoPlato.classList.remove('visible');
}

function cerrarFormPlato() {
    formPlato.reset();
    vistaPrevia.classList.add('oculto');
    vistaPrevia.removeAttribute('src');
    formPlato.classList.add('oculto');
}

document.querySelector('#btn-nuevo-plato').addEventListener('click', function () {
    limpiarMensajesPlato();
    formPlato.classList.remove('oculto');
    document.querySelector('#plato-nombre').focus();
});

document.querySelector('#btn-cancelar-plato').addEventListener('click', function () {
    limpiarMensajesPlato();
    cerrarFormPlato();
});

// vista previa de la imagen elegida (todavia no se subio nada)
inputImagen.addEventListener('change', function () {
    const archivo = inputImagen.files[0];
    if (!archivo) {
        vistaPrevia.classList.add('oculto');
        return;
    }
    vistaPrevia.src = URL.createObjectURL(archivo);
    vistaPrevia.classList.remove('oculto');
});

// guardar el plato: POST /api/platos con un FormData (texto + archivo)
formPlato.addEventListener('submit', async function (evento) {
    evento.preventDefault();
    limpiarMensajesPlato();

    const nombre = document.querySelector('#plato-nombre').value.trim();
    const categoria = document.querySelector('#plato-categoria').value;
    const archivo = inputImagen.files[0];

    // controles rapidos para avisar antes; el que decide es el backend
    if (nombre === '') {
        mostrarErrorPlato('El nombre del plato es obligatorio.');
        return;
    }
    if (categoria === '') {
        mostrarErrorPlato('Elegí una categoría.');
        return;
    }
    if (archivo && !['image/jpeg', 'image/png'].includes(archivo.type)) {
        mostrarErrorPlato('La imagen tiene que ser un archivo JPG o PNG.');
        return;
    }
    if (archivo && archivo.size > MAX_IMAGEN) {
        mostrarErrorPlato('La imagen no puede pesar más de 2 MB.');
        return;
    }

    const formulario = new FormData(formPlato); // nombre, categoria, descripcion e imagen
    if (!archivo) {
        formulario.delete('imagen'); // sin imagen: el plato usa sin-imagen.svg
    }

    try {
        const nuevo = await crearPlato(formulario); // datos.js
        platos.push(nuevo);
        platos.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')); // mantiene el orden alfabetico
        renderPlatos();
        refrescarEditor(); // ya se puede tildar en la semana que se esta armando
        cerrarFormPlato();
        exitoPlato.textContent = `Se agregó "${nuevo.nombre}". Ya lo podés elegir en los menús.`;
        exitoPlato.classList.add('visible');
    } catch (error) {
        mostrarErrorPlato(error.message); // nombre repetido, imagen invalida...
    }
});

// borrar un plato que nunca se publico
listaPlatos.addEventListener('click', async function (evento) {
    const boton = evento.target.closest('.btn-borrar-plato');
    if (!boton) {
        return;
    }
    const idPlato = Number(boton.dataset.plato);
    const plato = platos.find(p => p.id === idPlato);
    if (!confirm(`¿Borrar "${plato.nombre}"? No se puede deshacer.`)) {
        return;
    }

    limpiarMensajesPlato();
    try {
        await borrarPlato(idPlato); // DELETE /api/platos/{id}
        platos = platos.filter(p => p.id !== idPlato);
        noDisponibles.delete(idPlato);
        menusDia = await obtenerMenusDia(); // si estaba en un borrador, el backend lo saco de ahi
        menuPlatos = await obtenerMenuPlatos();
        renderPlatos();
        renderSemanas();
        refrescarEditor();
        exitoPlato.textContent = `Se borró "${plato.nombre}".`;
        exitoPlato.classList.add('visible');
    } catch (error) {
        mostrarErrorPlato(error.message); // ej: ya se publico en un menu
    }
});

// ---------- mensajes ----------
function mostrarError(mensaje) {
    cajaError.textContent = mensaje;
    cajaError.classList.add('visible');
}

function mostrarExito(mensaje) {
    cajaExito.textContent = mensaje;
    cajaExito.classList.add('visible');
}

function limpiarMensajes() {
    cajaError.textContent = '';
    cajaError.classList.remove('visible');
    cajaExito.textContent = '';
    cajaExito.classList.remove('visible');
}

cargarDatos(); // arranca la carga al abrir la pagina
