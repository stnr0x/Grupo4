// datos que vienen de datos.js (se llenan en cargarDatos)
let platos = [];
let pedidos = [];

let cancelando = null; // id del pedido al que se le pregunta "¿seguro?" antes de cancelar

let idUsuario = null; // id del usuario que inicio sesion

// selecciona el contenedor que ya existe en el html
const contenedor = document.querySelector('#lista-mis-pedidos');

// nombresLindos, nombreDia, formatearFecha, textoSemana, calcularPlazo, textoPlazo y textosEstado estan en datos.js

// funcion que muestra un mensaje en lugar de la lista (cargando, vacio o error)
function mostrarMensaje(texto, tipo) {
    contenedor.innerHTML = `<p class="mensaje ${tipo}">${texto}</p>`;
}

// funcion que trae los pedidos y los dibuja
async function cargarDatos() {
    mostrarMensaje('Cargando tus pedidos...', 'cargando'); // estado cargando, antes del await

    try {
        const usuario = await exigirSesion(false); // solo empleados (datos.js)
        if (usuario === null) {
            return; // no hay sesion: ya se fue al login
        }
        idUsuario = usuario.id;

        platos = await obtenerPlatos();
        pedidos = await obtenerPedidos(idUsuario); // GET /api/pedidos?idUsuario= (cruce 3); ya vienen confirmados si se vencio el plazo
        renderPedidos();
        mostrarRecordatorio(idUsuario); // datos.js
    } catch (error) {
        console.error('No se pudieron cargar los pedidos:', error); // para el programador
        mostrarMensaje('No pudimos cargar tus pedidos. Probá recargar la página.', 'error'); // estado error
    }
}

// true si el pedido ya es historial: se cancelo, o la semana ya termino
function esHistorial(pedido) {
    const sabado = sumarDias(lunesDe(pedido.pedidoDias[0].fechaEntrega), 5);
    return pedido.estado === 'CANCELADO' || fechaTexto(ahora()) > sabado;
}

// renglones del pedido: foto del plato, dia, nombre y nota
function crearDetalle(pedido) {
    let detalle = '';
    for (const pd of pedido.pedidoDias) {
        const plato = platos.find(p => p.id === pd.idPlato);
        let comentario = '';
        if (pd.comentario) {
            comentario = `<em>${escaparHtml(pd.comentario)}</em>`; // columna comentario de pedido_dia
        }
        detalle = detalle + `<li>
            <img src="${escaparHtml(plato.imagen)}" alt="" onerror="this.onerror=null; this.src='assets/img/sin-imagen.svg'">
            <span class="dia-pedido">${nombresLindos[nombreDia(pd.fechaEntrega)]} ${formatearFecha(pd.fechaEntrega)}</span>
            <span class="plato-pedido">${escaparHtml(plato.nombre)}${comentario}</span>
        </li>`;
    }
    return `<ul class="detalle-pedido">${detalle}</ul>`;
}

function crearBadge(pedido) {
    return `<span class="badge badge-${pedido.estado.toLowerCase()}">${textosEstado[pedido.estado]}</span>`;
}

// tarjeta de un pedido actual (el que se esta pidiendo o el de esta semana)
function crearTarjetaActual(pedido) {
    const primera = pedido.pedidoDias[0].fechaEntrega;
    const plazo = calcularPlazo(primera);
    const sePuedeModificar = ahora() < plazo; // pendiente o confirmado, hasta el viernes 12 hs

    // botones segun el estado
    let acciones = '';
    if (sePuedeModificar && cancelando === pedido.id) {
        // segundo paso de cancelar: pide confirmacion (CU010)
        acciones = `
            <span class="pregunta">¿Seguro que querés cancelar este pedido?</span>
            <button type="button" class="btn-peligro lleno" data-accion="cancelar-si" data-id="${pedido.id}">Sí, cancelar</button>
            <button type="button" data-accion="cancelar-no" data-id="${pedido.id}">No</button>`;
    } else if (sePuedeModificar) {
        acciones = `<a href="menu.html?editar=${pedido.id}">Modificar</a>`;
        if (pedido.estado === 'BORRADOR') {
            acciones = acciones + `<button type="button" class="btn-principal" data-accion="confirmar" data-id="${pedido.id}">Confirmar</button>`;
        }
        acciones = acciones + `<button type="button" class="btn-peligro" data-accion="cancelar" data-id="${pedido.id}">Cancelar</button>`;
    }

    let aviso = 'Los pedidos de esta semana ya cerraron.';
    if (sePuedeModificar && pedido.estado === 'BORRADOR') {
        aviso = `Podés modificarlo o cancelarlo hasta el ${textoPlazo(plazo)}. Después se confirma automáticamente.`;
    } else if (sePuedeModificar) {
        aviso = `Podés modificarlo o cancelarlo hasta el ${textoPlazo(plazo)}. Si lo modificás, vuelve a quedar pendiente.`;
    }

    return `<article class="tarjeta-pedido">
        <div class="tarjeta-cabecera">
            <h3>Semana del ${textoSemana(primera)}</h3>
            ${crearBadge(pedido)}
        </div>
        ${crearDetalle(pedido)}
        <p class="aviso-plazo">${aviso}</p>
        <div class="acciones-pedido">${acciones}</div>
    </article>`;
}

// tarjeta del historial: plegada y mas apagada
function crearTarjetaHistorial(pedido, sePuedeRepetir) {
    let repetir = '';
    if (sePuedeRepetir) {
        repetir = `<div class="acciones-pedido"><a href="menu.html?repetir=${pedido.id}">Repetir pedido</a></div>`;
    }
    return `<details class="tarjeta-pedido historial">
        <summary>
            <span>Semana del ${textoSemana(pedido.pedidoDias[0].fechaEntrega)}</span>
            ${crearBadge(pedido)}
        </summary>
        ${crearDetalle(pedido)}
        ${repetir}
    </details>`;
}

// funcion que dibuja los pedidos del usuario: los actuales arriba y el historial abajo
function renderPedidos() {
    if (pedidos.length === 0) {
        mostrarMensaje('Todavía no hiciste ningún pedido. <a href="menu.html">Ir al menú</a>', 'vacio'); // estado vacio
        return;
    }

    // de la semana mas nueva a la mas vieja (por fecha de entrega, no por id)
    const ordenados = [...pedidos].sort((a, b) =>
        b.pedidoDias[0].fechaEntrega.localeCompare(a.pedidoDias[0].fechaEntrega) || b.id - a.id);
    const actuales = ordenados.filter(pedido => !esHistorial(pedido));
    const historial = ordenados.filter(esHistorial);

    // "Repetir" solo si todavia no pidio la semana que se esta pidiendo (y esta abierta)
    const enCurso = lunesSemanaQueViene();
    const sePuedeRepetir = buscarPedidoDeLaSemana(pedidos, enCurso, idUsuario) === undefined;

    let html = '<h2 class="titulo-seccion">Pedido actual</h2>';
    if (actuales.length === 0) {
        html = html + '<p class="mensaje vacio">No tenés ningún pedido en curso. <a href="menu.html">Ir al menú</a></p>';
    }
    for (const pedido of actuales) {
        html = html + crearTarjetaActual(pedido);
    }
    if (historial.length > 0) {
        html = html + '<h2 class="titulo-seccion">Historial</h2>';
        for (const pedido of historial) {
            html = html + crearTarjetaHistorial(pedido, sePuedeRepetir);
        }
    }
    contenedor.innerHTML = html;
}

// escucha los clicks en los botones de los pedidos
contenedor.addEventListener('click', async function (evento) {
    const boton = evento.target.closest('button[data-accion]'); // el boton que se toco
    if (!boton) {
        return; // se toco afuera de un boton (o el link de Modificar, que navega solo)
    }

    const id = Number(boton.dataset.id); // Number porque dataset devuelve texto

    try {
        if (boton.dataset.accion === 'confirmar') {
            await cambiarEstadoPedido(id, 'CONFIRMADO'); // CU008: PATCH /api/pedidos/{id}/estado
            pedidos = await obtenerPedidos(idUsuario); // vuelve a leer de la base
        } else if (boton.dataset.accion === 'cancelar') {
            cancelando = id; // muestra la pregunta
        } else if (boton.dataset.accion === 'cancelar-si') {
            cancelando = null;
            await cambiarEstadoPedido(id, 'CANCELADO'); // CU010
            pedidos = await obtenerPedidos(idUsuario);
        } else if (boton.dataset.accion === 'cancelar-no') {
            cancelando = null; // vuelve a los botones normales
        }
        renderPedidos();
        mostrarRecordatorio(idUsuario); // cambio el estado: se actualiza el cartel
    } catch (error) {
        renderPedidos();
        contenedor.insertAdjacentHTML('afterbegin', `<p class="mensaje error">${escaparHtml(error.message)}</p>`);
    }
});

cargarDatos(); // arranca la carga al abrir la pagina
