// datos que viene de los json (se llenan en cargarDatos)
let platos = [];
let menusDia = [];
let menuPlatos = [];

let seleccion = {}; // plato elegido en cada menu: { idMenuDia: idPlato }
let notas = {}; // nota opcional de cada dia: { idMenuDia: 'Sin sal' } (columna comentario de pedido_dia)
const MAX_NOTA = 200; // el mismo limite que @Size(max = 200) del backend y VARCHAR(200) de la tabla
let asistencia = []; // dias de asistencia guardados, ej: ['lunes', 'miercoles']
let pedidoEditando = null; // pedido que se esta modificando (viene de Mis pedidos)
let pedidoRepetir = null; // pedido anterior que se quiere repetir (viene de Mis pedidos)
let plazo = null; // viernes a las 12 hs anterior a la semana del menu
let lunesPedido = null; // lunes de la semana para la que se pide
let eligiendo = false; // true si la pantalla esta mostrando los platos para elegir

let idUsuario = null; // id del usuario que inicio sesion

// selecciona los elementos que ya existen en el html
const form = document.querySelector('#form-pedido');
const cajaError = document.querySelector('#error-pedido');
const contenedorPlatos = document.querySelector('#lista-platos');
const bloquePedido = document.querySelector('#bloque-pedido');
const tarjetaPedidoHecho = document.querySelector('#pedido-hecho');

// elementos de la asistencia
const panelAsistencia = document.querySelector('#panel-asistencia');
const resumenAsistencia = document.querySelector('#resumen-asistencia');
const errorAsistencia = document.querySelector('#error-asistencia');

// nombresDias, nombresLindos, nombreDia, formatearFecha, calcularPlazo y textoPlazo estan en datos.js

// funcion que muestra un mensaje en lugar de los platos (cargando, vacio o error)
function mostrarMensaje(texto, tipo) {
    contenedorPlatos.innerHTML = `<p class="mensaje ${tipo}">${texto}</p>`;
}

// funcion que trae los datos y decide que mostrar
async function cargarDatos() {
    mostrarMensaje('Cargando el menú...', 'cargando'); // estado cargando, antes del await

    try {
        const usuario = await exigirSesion(false); // solo empleados (datos.js)
        if (usuario === null) {
            return; // no hay sesion: ya se fue al login
        }
        idUsuario = usuario.id;

        mostrarRecordatorio(idUsuario); // datos.js

        lunesPedido = lunesSemanaQueViene(); // semana para la que se pide (datos.js)
        plazo = calcularPlazo(lunesPedido);

        platos = await obtenerPlatos(); // las funciones obtener... estan en datos.js
        asistencia = await obtenerAsistencia(idUsuario);
        const pedidos = await obtenerPedidos(idUsuario); // solo los mios: /api/pedidos?idUsuario=
        await cargarMenus(); // ya vienen filtrados por el backend

        mostrarSemana();
        if (asistencia.length > 0) {
            mostrarResumenAsistencia(); // si ya estaba guardada, muestra la leyenda
        }

        const plazoAbierto = ahora() < plazo;
        const pedidoSemana = buscarPedidoDeLaSemana(pedidos, lunesPedido, idUsuario);
        const idEditar = Number(new URLSearchParams(location.search).get('editar')); // menu.html?editar=1

        if (pedidoSemana !== undefined && pedidoSemana.id === idEditar && plazoAbierto) {
            empezarEdicion(pedidoSemana); // viene de Mis pedidos a modificar
        } else if (pedidoSemana !== undefined) {
            mostrarPedidoHecho(pedidoSemana); // ya pidio esta semana
            return;
        } else if (!plazoAbierto) {
            mostrarPlazoCerrado(); // no pidio y ya cerro el plazo
            return;
        } else {
            document.querySelector('#leyenda-plazo').textContent = `Podés hacer tu pedido hasta el ${textoPlazo(plazo)}.`;
            const idRepetir = Number(new URLSearchParams(location.search).get('repetir')); // menu.html?repetir=1
            pedidoRepetir = pedidos.find(pedido => pedido.id === idRepetir) ?? null;
            if (pedidoRepetir !== null) {
                repetirPedido(); // viene de Mis pedidos: deja elegidos los mismos platos
            }
        }

        eligiendo = true;
        renderMenuSemana();
        renderResumen();
    } catch (error) {
        console.error('No se pudo cargar el menú:', error); // para el programador
        mostrarMensaje('No pudimos cargar el menú. Probá recargar la página.', 'error'); // estado error
    }
}

// GET /api/menus?idUsuario= : el backend (MenuService) devuelve solo los menus
// publicados, sin feriados y de los dias que el empleado asiste.
// Despues trae solo las opciones (menu_plato) de esos menus.
async function cargarMenus() {
    menusDia = await obtenerMenusEmpleado(idUsuario);
    menuPlatos = await obtenerOpcionesDe(menusDia);
}

// escribe la semana del pedido, ej: '07/12 al 12/12'
function mostrarSemana() {
    document.querySelector('#semana-pedido').textContent = textoSemana(lunesPedido);
}

// devuelve un array con los dias tildados, ej: ['lunes', 'miercoles']
function diasMarcados() {
    const marcados = document.querySelectorAll('input[name="dia"]:checked');
    const dias = [];
    for (const check of marcados) {
        dias.push(check.value);
    }
    return dias;
}

// ---------- estados de la pantalla ----------

// carga los platos del pedido para modificarlos
function empezarEdicion(pedido) {
    pedidoEditando = pedido;
    // marca los platos que ya tenia. Si la asistencia cambio, los dias que ya
    // no viene no estan en menusDia (el backend no los manda) y se saltean.
    for (const pd of pedido.pedidoDias) {
        if (menusDia.some(menu => menu.id === pd.idMenuDia)) {
            seleccion[pd.idMenuDia] = pd.idPlato;
            if (pd.comentario) {
                notas[pd.idMenuDia] = pd.comentario; // la nota que ya tenia
            }
        }
    }
    let leyenda = `Estás modificando tu pedido. Podés cambiarlo hasta el ${textoPlazo(plazo)}.`;
    if (pedido.estado === 'CONFIRMADO') {
        leyenda = leyenda + ' Al guardar vuelve a quedar pendiente: confirmalo de nuevo desde Mis pedidos, o se confirma solo al cerrar el plazo.';
    }
    document.querySelector('#leyenda-plazo').textContent = leyenda;
    document.querySelector('#btn-guardar-pedido').textContent = 'Guardar cambios';
}

// deja elegidos los platos de un pedido anterior: lunes con lunes, martes con martes...
// No guarda nada: el empleado revisa y toca Guardar. Los que no se pueden repetir quedan sin elegir.
function repetirPedido() {
    const faltan = [];
    for (const menu of menusDia) {
        if (seleccion[menu.id] !== undefined) {
            continue; // ese dia ya lo eligio
        }
        const anterior = pedidoRepetir.pedidoDias.find(pd => nombreDia(pd.fechaEntrega) === nombreDia(menu.fecha));
        const opcion = anterior && menuPlatos.find(mp => mp.idMenuDia === menu.id && mp.idPlato === anterior.idPlato);
        if (opcion && opcion.stockDisponible > 0) {
            seleccion[menu.id] = anterior.idPlato;
            if (anterior.comentario) {
                notas[menu.id] = anterior.comentario;
            }
        } else {
            faltan.push(nombresLindos[nombreDia(menu.fecha)]);
        }
    }

    let leyenda = `Repetimos tu pedido de la semana del ${textoSemana(pedidoRepetir.pedidoDias[0].fechaEntrega)}. Revisalo y guardalo antes del ${textoPlazo(plazo)}.`;
    if (faltan.length > 0) {
        leyenda = leyenda + ` Te falta elegir: ${faltan.join(', ')} (ese día no habías pedido o el plato no está disponible).`;
    }
    document.querySelector('#leyenda-plazo').textContent = leyenda;
}

// esconde la eleccion y muestra la tarjeta del pedido ya hecho
function mostrarPedidoHecho(pedido) {
    let detalle = '';
    for (const pd of pedido.pedidoDias) {
        const plato = platos.find(p => p.id === pd.idPlato);
        const nota = pd.comentario ? ` <em>(${escaparHtml(pd.comentario)})</em>` : '';
        detalle = detalle + `<li><strong>${nombresLindos[nombreDia(pd.fechaEntrega)]} ${formatearFecha(pd.fechaEntrega)}:</strong> ${escaparHtml(plato.nombre)}${nota}</li>`;
    }

    let aviso = 'El plazo cerró: tu pedido ya no se puede modificar.';
    if (ahora() < plazo) {
        aviso = `Podés modificarlo o cancelarlo desde Mis pedidos hasta el ${textoPlazo(plazo)}.`;
        if (pedido.estado === 'BORRADOR') {
            aviso = aviso + ' Después se confirma automáticamente.';
        }
    }

    tarjetaPedidoHecho.innerHTML = `
        <div class="pedido-hecho-cabecera">
            <h2>✓ Pedido registrado para la semana del ${document.querySelector('#semana-pedido').textContent}</h2>
            <span class="badge badge-${pedido.estado.toLowerCase()}">${textosEstado[pedido.estado]}</span>
        </div>
        <ul>${detalle}</ul>
        <p>${aviso}</p>
        <a href="mis-pedidos.html" class="btn-link">Ir a Mis pedidos</a>
    `;
    bloquePedido.classList.add('oculto');
    tarjetaPedidoHecho.classList.remove('oculto');
}

// no hizo pedido y el plazo ya vencio
function mostrarPlazoCerrado() {
    mostrarMensaje(`El plazo para pedir esta semana cerró el ${textoPlazo(plazo)}.`, 'vacio');
    document.querySelector('#seccion-resumen').classList.add('oculto');
}

// ---------- dibujar el menu ----------

// funcion que arma el html de la tarjeta de un plato
function crearOpcion(menu, plato) {
    let clase = 'opcion-plato';
    const elegido = seleccion[menu.id]; // plato elegido en este dia (o undefined)

    if (elegido === plato.id) {
        clase = clase + ' seleccionado'; // es el plato elegido
    } else if (elegido !== undefined) {
        clase = clase + ' bloqueado'; // ya hay otro elegido en este dia
    }

    // escaparHtml: los platos nuevos los escribe el admin (datos.js)
    return `<article class="${clase}" data-menu="${menu.id}" data-plato="${plato.id}">
        <img src="${escaparHtml(plato.imagen)}" alt="${escaparHtml(plato.nombre)}" onerror="this.onerror=null; this.src='assets/img/sin-imagen.svg'">
        <span class="categoria-plato">${escaparHtml(plato.categoria)}</span>
        <h4>${escaparHtml(plato.nombre)}</h4>
        <p>${escaparHtml(plato.descripcion)}</p>
    </article>`;
}

// campo para la nota del dia. Solo aparece cuando ya eligio el plato de ese dia.
function crearNota(menu) {
    if (seleccion[menu.id] === undefined) {
        return '';
    }
    return `<label class="nota-dia">
        Nota para la cocina (opcional)
        <input type="text" class="input-nota" data-menu="${menu.id}" maxlength="${MAX_NOTA}"
            placeholder="Ej: sin sal, sin cebolla, aderezo aparte" value="${escaparHtml(notas[menu.id])}">
    </label>`;
}

// funcion que arma el bloque de un dia con sus platos
function crearBloqueDia(menu) {
    const opciones = menuPlatos.filter(mp => mp.idMenuDia === menu.id); // los platos de este menu
    let html = '';
    for (const mp of opciones) {
        const plato = platos.find(p => p.id === mp.idPlato); // busca los datos del plato
        html = html + crearOpcion(menu, plato);
    }
    return `<div class="dia-bloque">
        <h3>${menu.descripcion} · ${formatearFecha(menu.fecha)}</h3>
        <div class="opciones">${html}</div>
        ${crearNota(menu)}
    </div>`;
}

// funcion que dibuja los menus de la semana con sus platos.
// menusDia ya viene filtrado por el backend: solo los dias que viene el empleado.
function renderMenuSemana() {
    if (asistencia.length === 0) {
        mostrarMensaje('Configurá tu asistencia para ver el menú.', 'vacio'); // ej: usuario recien registrado
        return;
    }
    if (menusDia.length === 0) {
        mostrarMensaje('Todavía no hay menú publicado para los días que venís.', 'vacio'); // estado vacio
        return;
    }

    let html = '';
    for (const menu of menusDia) {
        html = html + crearBloqueDia(menu);
    }
    contenedorPlatos.innerHTML = html;
}

// escucha los clicks en las tarjetas de platos
contenedorPlatos.addEventListener('click', function (evento) {
    const tarjeta = evento.target.closest('.opcion-plato'); // la tarjeta que se toco
    if (!tarjeta) {
        return; // se toco afuera de una tarjeta
    }

    const idMenu = Number(tarjeta.dataset.menu); // Number porque dataset devuelve texto
    const idPlato = Number(tarjeta.dataset.plato);

    if (seleccion[idMenu] === idPlato) {
        delete seleccion[idMenu]; // se toco el elegido: se deselecciona
        delete notas[idMenu]; // y su nota
    } else if (seleccion[idMenu] === undefined) {
        seleccion[idMenu] = idPlato; // el dia estaba libre: se elige
    } else {
        return; // esta bloqueado: no hace nada
    }

    renderMenuSemana();
    renderResumen();
});

// escucha lo que se escribe en las notas: se guarda en notas{} y se actualiza el resumen
// (no se redibujan los platos, asi el campo no pierde el foco mientras escribe)
contenedorPlatos.addEventListener('input', function (evento) {
    if (!evento.target.classList.contains('input-nota')) {
        return;
    }
    notas[Number(evento.target.dataset.menu)] = evento.target.value;
    renderResumen();
});

// funcion que dibuja el resumen con los platos elegidos
function renderResumen() {
    const contenedor = document.querySelector('#resumen-pedido');
    let html = '';

    for (const menu of menusDia) {
        const idPlato = seleccion[menu.id];
        if (idPlato !== undefined) {
            const plato = platos.find(p => p.id === idPlato);
            let nota = '';
            if (notas[menu.id] && notas[menu.id].trim() !== '') {
                nota = ` <em>(${escaparHtml(notas[menu.id].trim())})</em>`;
            }
            html = html + `<li><strong>${menu.descripcion} (${formatearFecha(menu.fecha)}):</strong> ${escaparHtml(plato.nombre)}${nota}</li>`;
        }
    }

    if (html === '') {
        contenedor.innerHTML = '<p class="resumen-vacio">Todavía no elegiste ningún plato.</p>';
        return;
    }
    contenedor.innerHTML = `<ul>${html}</ul>`;
}

// ---------- guardar el pedido ----------

// funciones para mostrar y limpiar el error del pedido
function mostrarError(mensaje) {
    cajaError.textContent = mensaje;
    cajaError.classList.add('visible');
}

function limpiarError() {
    cajaError.textContent = '';
    cajaError.classList.remove('visible');
}

// escucha el envio del formulario
form.addEventListener('submit', async function (evento) {
    evento.preventDefault(); // evita que se recargue la pagina

    if (ahora() >= plazo) {
        mostrarError(`El plazo para pedir cerró el ${textoPlazo(plazo)}.`);
        return;
    }

    if (asistencia.length === 0) {
        mostrarError('Configurá tu asistencia antes de guardar el pedido.');
        return;
    }
    if (menusDia.length === 0) {
        mostrarError('No hay menú publicado para los días que venís.');
        return;
    }

    const menusElegidos = menusDia; // ya son solo los dias que viene (filtro del backend)
    for (const menu of menusElegidos) {
        if (seleccion[menu.id] === undefined) {
            mostrarError('Elegí un plato para cada día que marcaste.');
            return;
        }
    }

    limpiarError();

    // arma un PedidoDia por cada dia elegido (tabla pedido_dia)
    const pedidoDias = [];
    for (const menu of menusElegidos) {
        const nota = (notas[menu.id] || '').trim();
        pedidoDias.push({
            fechaEntrega: menu.fecha,
            idMenuDia: menu.id,
            idPlato: seleccion[menu.id],
            comentario: nota === '' ? null : nota // columna comentario de pedido_dia (opcional)
        });
    }

    // la cabecera (tabla pedido). La fecha, el estado BORRADOR y el id los pone el backend
    const pedido = {
        idUsuario: idUsuario,
        pedidoDias: pedidoDias
    };

    try {
        let guardado;
        if (pedidoEditando !== null) {
            // modificar: se actualiza el mismo pedido, no se crea otro (PUT)
            pedido.id = pedidoEditando.id;
            guardado = await actualizarPedido(pedido);
        } else {
            guardado = await guardarPedido(pedido); // POST /api/pedidos
        }
        mostrarRecordatorio(idUsuario); // ya pidio: el cartel cambia
        mostrarPedidoHecho(guardado); // esconde la eleccion y muestra el pedido registrado, sin recargar
    } catch (error) {
        // el backend rechazo el pedido: muestra el motivo (plazo cerrado, sin stock, dia no laborable...)
        mostrarError(error.message);
    }
});

// ---------- asistencia ----------

// muestra la leyenda chica con los dias y esconde los checkboxes
function mostrarResumenAsistencia() {
    const nombres = [];
    for (const dia of asistencia) {
        nombres.push(nombresLindos[dia]);
    }
    document.querySelector('#dias-asistencia').textContent = nombres.join(', ');
    panelAsistencia.classList.add('oculto');
    resumenAsistencia.classList.remove('oculto');
}

// boton guardar asistencia
document.querySelector('#btn-guardar-asistencia').addEventListener('click', async function () {
    const dias = diasMarcados();

    if (dias.length === 0) {
        errorAsistencia.textContent = 'Marcá al menos un día de asistencia.'; // CU005 flujo 2A
        errorAsistencia.classList.add('visible');
        return;
    }

    errorAsistencia.textContent = '';
    errorAsistencia.classList.remove('visible');

    try {
        await guardarAsistencia(idUsuario, dias); // PUT /api/asistencias (no cambia un pedido ya hecho)
    } catch (error) {
        errorAsistencia.textContent = 'No se pudo guardar la asistencia: ' + error.message;
        errorAsistencia.classList.add('visible');
        return;
    }
    asistencia = dias;
    mostrarResumenAsistencia();

    if (!eligiendo) {
        return; // ya pidio o cerro el plazo: no se vuelven a dibujar los platos
    }

    // cambiaron los dias: se le vuelven a pedir los menus al backend
    try {
        await cargarMenus();
    } catch (error) {
        mostrarMensaje('No pudimos cargar el menú. Probá recargar la página.', 'error');
        return;
    }

    // si se quito un dia, se borra el plato que estaba elegido ese dia
    for (const idMenu of Object.keys(seleccion)) {
        if (!menusDia.some(menu => menu.id === Number(idMenu))) {
            delete seleccion[idMenu];
            delete notas[idMenu];
        }
    }

    if (pedidoRepetir !== null) {
        repetirPedido(); // los dias que se agregaron tambien se repiten
    }
    mostrarRecordatorio(idUsuario);
    renderMenuSemana();
    renderResumen();
});

// boton modificar asistencia
document.querySelector('#btn-modificar-asistencia').addEventListener('click', function () {
    // vuelve a tildar los checkboxes segun lo guardado
    for (const check of document.querySelectorAll('input[name="dia"]')) {
        check.checked = asistencia.includes(check.value);
    }
    resumenAsistencia.classList.add('oculto');
    panelAsistencia.classList.remove('oculto');
});

cargarDatos(); // arranca la carga al abrir la pagina
