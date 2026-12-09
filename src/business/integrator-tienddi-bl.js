const fs = require("fs");
const moment = require("moment");
const { setUncaughtExceptionCaptureCallback } = require("process");
const objGestorBd = require("../helpers/gestorBd");
const objGestorSQL = require("../helpers/gestorSQL");
const axios = require("axios");
const fileManager = require("utilities_cuenti/vendor/fileManager");
const crypto = require("crypto");
const { json } = require("stream/consumers");
const e = require("express");
let $ = {};

let redondeo = function (numero, decimales) {
  var flotante = parseFloat(numero);
  var resultado =
    Math.round(flotante * Math.pow(10, decimales)) / Math.pow(10, decimales);
  return resultado;
};

let redondearDecimalesEspecial = function (numero, decimales) {
  numeroRegexp = new RegExp("\\d\\.(\\d){" + decimales + ",}"); // Expresion regular para numeros con un cierto numero de decimales o mas
  if (numeroRegexp.test(numero)) {
    // Ya que el numero tiene el numero de decimales requeridos o mas, se realiza el redondeo
    return Number(numero.toFixed(decimales));
  } else {
    return Number(numero.toFixed(decimales)) === 0 ? 0 : numero; // En valores muy bajos, se comprueba si el numero es 0 (con el redondeo deseado), si no lo es se devuelve el numero otra vez.
  }
};
let RoundHalfDown = function (num) {
  return -Math.round(-num);
};
let reondeoCentimos = function (
  valor,
  digitos,
  es_decimal,
  cantidad_decimales,
) {
  if (!es_decimal) {
    let e = Math.pow(10, digitos);
    let v = valor / e;
    let v1 = RoundHalfDown(v);
    let r = v1 * e;
    r = parseFloat(r);
    if (isNaN(r)) {
      r = 0;
    }
    return r;
  } else {
    //preferiblemente  cantidad_decimales=2 y digitos=1
    let parte_decimal = valor % 1;
    parte_decimal = Math.round(
      parseFloat(parte_decimal) * Math.pow(10, cantidad_decimales),
    );
    if (parte_decimal === 0) {
      return reondeoCentimos(valor, digitos, false, cantidad_decimales);
    }
    let e = Math.pow(10, digitos);
    let v = parte_decimal / e;
    let v1 = RoundHalfDown(v);
    v1 = v1 * e;
    let v2 = parseFloat(Math.trunc(valor) + "." + v1.toString());
    let r = v2;
    r = parseFloat(r);
    if (isNaN(r)) {
      r = 0;
    }
    return r;
  }
};
let ajusteDinero = function (valor) {
  return reondeoCentimos(valor, 0, false, 0);
};
$.get_imagen_base64 = async function (url) {
  console.log(url);
  console.log("inicio get_imagen_base64");
  try {
    var config = {
      method: "get",
      timeout: 1000 * 20, // Wait for 5 seconds
      url: url,
      responseType: "arraybuffer",
      headers: {
        Accept: "application/pdf",
      },
    };
    const resp = await axios(config);
    let r = fileManager.fileToBase64({ content: resp.data });
    //let inner_html = resp.data;
    console.log("fin printDocumentPdfUrl");
    return r;
  } catch (err) {
    console.log("fin con error get_imagen_base64");
    // Handle Error Here
    console.error(err);
    try {
    } catch (error) {}
    throw err;
  }
};
$.get_data_imagen = async (
  id_company,
  id_producto,
  imagen_base64,
  rows_imagen,
) => {
  let conn = null;
  let row = null;
  try {
    if (id_producto == 3609) {
      console.log(1);
    }
    if (rows_imagen !== null) {
      row = [];
      //ya tengo todo local
      for (let i = 0; i < rows_imagen.length; i++) {
        if (rows_imagen[i].id_externo == id_producto) {
          row = [rows_imagen[i]];
          break;
        }
      }
    } else {
      //llamo a la bd
      conn = await objGestorBd.getConnectionEmpresa(id_company);
      //validar configuracion sucursal para ver si aplico impuestos y si aplico impuestos al consumo
      let SQL =
        "SELECT id_imagen,ext1,ext2,numero_imagen FROM adm_imagenes WHERE id_externo=:id_externo and tipo=1;";
      let row = await conn.query2(SQL, { id_externo: id_producto });
    }
    let r = {
      ur1: "",
      ext: "",
      base64: null,
    };
    if (row.length === 0) {
      return null;
    } else {
      if (row[0].ext1 === null) {
        r.url =
          "https://tienddi.co/s3_imagenes/" +
          id_company +
          "/imagenes/" +
          row[0].id_imagen +
          "." +
          row[0].ext1;
        r.ext = row[0].ext1;
      } else {
        if (row[0].ext1 === "") {
          r.url =
            "https://tienddi.co/s3_imagenes/" +
            id_company +
            "/imagenes/" +
            row[0].id_imagen +
            "." +
            row[0].ext1;
          r.ext = row[0].ext1;
        } else {
          r.url =
            "https://tienddi.co/s3_imagenes/" +
            id_company +
            "/imagenes/" +
            row[0].id_imagen +
            "-400." +
            row[0].ext2;
          r.ext = row[0].ext2;
        }
      }
    }
    if (r === null) {
      return await null;
    } else {
      //bajar base64 de la imagen
      if (imagen_base64) {
        r.base64 = await $.get_imagen_base64(r.url);
      }
      return await r;
    }
    //http://localhost:8084/jServerj4ErpPro/com/j4ErpPro/server/adm/imagenes/consultarImagenUrl/1/21
  } catch (error) {
    console.error(error);
    return null;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.get_data_compound = async (
  id_company,
  data,
  id_producto,
  rows_sucursal,
  rows_categoria,
  rows_imagen,
) => {
  let conn = null;
  let errorBd = false;
  let rows = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = objGestorSQL.getSqlNombre("integrador_tienddi", "list_compuesto");
    rows = await conn.query2(SQL, { id_producto: id_producto });
  } catch (error) {
    console.error(error);
    errorBd = true;
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
  if (errorBd) {
    return [];
  }
  let lst = [];
  let _data = fileManager.copyObject(data);
  _data.imagen_base64 = false;
  for (const row of rows) {
    //voy a optener data full del compuesto
    let product = await $.get_data_product_id(
      id_company,
      data,
      row.id_producto,
      rows_sucursal,
      rows_categoria,
      rows_imagen,
    );
    lst.push({
      product: product,
      quantity:
        redondeo(parseFloat(row.unidades), 2) < 0
          ? 0
          : redondeo(parseFloat(row.unidades), 2), //validar
      id_product: row.id_producto,
      id_product_compound: row.id_producto_compuesto,
    });
  }
  return lst;
};

$.get_data_product_id = async (
  id_company,
  data,
  id_producto,
  rows_sucursal,
  rows_categoria,
  rows_imagen,
) => {
  let conn = null;
  let errorBd = false;
  let rows = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = objGestorSQL.getSqlNombre(
      "integrador_tienddi",
      "list_product_tienddi",
    );
    SQL = SQL.replace("{{adicional}}", "AND p.id_producto=" + id_producto);
    SQL = SQL.replace("and p.id_producto=881", "");
    SQL = SQL.replace("es_ingrediente=0 AND", "");
    SQL = SQL.replace("LIMIT :desde,:total", "");
    rows = await conn.query2(SQL, {
      id_sucursal: data.id_branch,
      desde: 0,
      hasta: 1,
    });
    console.log(1);
  } catch (error) {
    console.error(error);
    errorBd = true;
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
  if (errorBd) {
    return [];
  }
  let lst = [];
  let _data = fileManager.copyObject(data);
  _data.imagen_base64 = false;
  for (const row of rows) {
    lst.push(
      await $.generate_product(
        id_company,
        data,
        row,
        rows_categoria,
        rows_sucursal,
        rows_imagen,
        true,
      ),
    );
  }
  return lst;
};
$.get_data_products = async (id_company, data) => {
  let conn = null;
  let errorBd = false;
  let rows_sucursal = null;
  let rows = null;
  let rows_categoria = null;
  let rows_imagen = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    //validar configuracion sucursal para ver si aplico impuestos y si aplico impuestos al consumo
    let SQLSucursal = objGestorSQL.getSqlNombre(
      "integrador_tienddi",
      "config_sucursal",
    );
    rows_sucursal = await conn.query2(SQLSucursal, {
      id_sucursal: data.id_branch,
    });

    let SQL = objGestorSQL.getSqlNombre(
      "integrador_tienddi",
      "list_product_tienddi",
    );
    SQL = SQL.replace("{{adicional}}", "");
    //paginacion
    let desde_paginacion = 0;
    let total_paginacion = 50000;
    if (data.pagina > -1) {
      //validar pagina
      if (data.pagina == 0) {
        desde_paginacion = 0;
      } else {
        desde_paginacion = data.pagina * total_paginacion;
      }
    }
    rows = await conn.query2(SQL, {
      id_sucursal: data.id_branch,
      desde: desde_paginacion,
      total: total_paginacion,
    });

    let SQlCategoria = objGestorSQL.getSqlNombre(
      "integrador_tienddi",
      "list_categorias",
    );
    rows_categoria = await conn.query2(SQlCategoria, {});

    //bajarnos lista de imagenes
    SQL =
      "SELECT id_imagen,ext1,ext2,numero_imagen,id_externo FROM adm_imagenes WHERE tipo=1 GROUP BY id_externo ;";
    rows_imagen = await conn.query2(SQL, {});
    //http://localhost:8084/jServerj4ErpPro/com/j4ErpPro/server/adm/imagenes/consultarImagenUrl/1/21
  } catch (error) {
    console.error(error);
    errorBd = true;
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }

  if (errorBd) {
    return [];
  }
  rows_sucursal = rows_sucursal[0];
  rows_sucursal.vender_con_impuestos = parseInt(
    rows_sucursal.vender_con_impuestos,
  );
  rows_sucursal.vender_impuestos_agregado = parseInt(
    rows_sucursal.vender_impuestos_agregado,
  );
  rows_sucursal.activar_venta_compra_licores = parseInt(
    rows_sucursal.activar_venta_compra_licores,
  );
  rows_sucursal.vender_ip_estampilla = parseInt(
    rows_sucursal.vender_ip_estampilla,
  );
  let lst = [];
  for (const row of rows) {
    if (row.nombre !== null) {
      if (row.nombre.length > 3) {
        lst.push(
          await $.generate_product(
            id_company,
            data,
            row,
            rows_categoria,
            rows_sucursal,
            rows_imagen,
          ),
        );
      } else {
        console.log(1);
      }
    }
  }
  return lst;
};

$.generate_product = async function (
  id_company,
  data,
  row,
  rows_categoria,
  rows_sucursal,
  rows_imagen,
  cyclic,
) {
  cyclic = cyclic === undefined ? false : cyclic; //si es tru si o si es estandar y no llama a nada mas para evitar ciclicida
  let aux_imagen = null;
  aux_imagen = await $.get_data_imagen(
    id_company,
    row.id_producto,
    data.imagen_base64,
    rows_imagen,
  );
  let url_imagen = null;
  let url_base64 = null;
  if (aux_imagen !== null) {
    url_imagen = aux_imagen.url;
    url_base64 = aux_imagen.base64;
  }
  row.precio_venta_online = parseFloat(row.precio_venta_online);
  row.precio_venta = parseFloat(row.precio_venta);
  row.valor_impuesto = parseFloat(row.valor_impuesto);
  row.total_impoconsumo = parseFloat(row.total_impoconsumo);
  row.total_estampilla = parseFloat(row.total_estampilla);

  //calcular precio unitario
  row.precio_venta_online =
    row.precio_venta_online === null ? 0 : row.precio_venta_online;

  if (row.precio_venta_online === 0 && row.precio_venta > 0) {
    row.precio_venta_online = row.precio_venta;
    if (row.valor_impuesto > 0) {
      //agregar impuesto ya que precio_venta_online es con impuestos incluidos
      row.precio_venta_online ==
        row.precio_venta_online +
          row.precio_venta_online * (row.valor_impuesto / 100);
    }
  }
  //al precio  row.precio_venta_online quitarle la parte que es de impuestos
  if (row.valor_impuesto > 0) {
    var auxImpuesto = row.valor_impuesto / 100 + 1;
    row.precio_venta_online = row.precio_venta_online / auxImpuesto;
  }
  //calcular total con iva
  if (
    !(
      rows_sucursal.activar_venta_compra_licores === 1 &&
      rows_sucursal.vender_ip_estampilla === 1
    )
  ) {
    row.total_impoconsumo = 0;
    row.total_estampilla = 0;
  }
  //calcular impuestos
  //si tengo configurado no vender con impuestos entonces pongo valor en 0
  if (
    rows_sucursal.vender_con_impuestos === 0 &&
    rows_sucursal.vender_impuestos_agregado === 0
  ) {
    row.valor_impuesto = 0;
    row.total_impoconsumo = 0;
    row.total_estampilla = 0;
  }
  let total_impuestos_tax = 0;
  let total_price = row.precio_venta_online;
  if (row.valor_impuesto > 0) {
    total_price =
      row.precio_venta_online +
      row.precio_venta_online * (row.valor_impuesto / 100);
    total_impuestos_tax = total_price - row.precio_venta_online;
  }
  total_price = total_price + row.total_impoconsumo + row.total_estampilla;
  //sino vendo con impuestos pero los agrego
  if (
    rows_sucursal.vender_con_impuestos === 0 &&
    rows_sucursal.vender_impuestos_agregado === 1
  ) {
    total_impuestos_tax = 0;
    row.valor_impuesto = 0;
    row.total_impoconsumo = 0;
    row.total_estampilla = 0;
    row.precio_venta_online = total_price;
  }
  let name_category = "";
  let name_subcategory = null;
  //organizar categorias
  //si la categoria actual no tiene padre entonces category es nombre_categoria
  for (let i = 0; i < rows_categoria.length; i++) {
    if (rows_categoria[i].id_categoria === row.id_categoria) {
      if (rows_categoria[i].id_categoria_padre === null) {
        //no es una subcategoria
        name_category = rows_categoria[i].nombre_categoria;
      } else {
        //es una subcategoria
        name_subcategory = rows_categoria[i].nombre_categoria;
        //buscar nombre del padre
        for (let j = 0; j < rows_categoria.length; j++) {
          if (
            rows_categoria[j].id_categoria ===
            rows_categoria[i].id_categoria_padre
          ) {
            name_category = rows_categoria[j].nombre_categoria;
            break;
          }
        }
      }
      break;
    }
  }
  let tax_type = "TAX_STANDARD";
  //buscar tax_type
  switch (row.tipo_impuesto) {
    case 1:
      tax_type = "TAX_STANDARD";
      break;
    case 2:
      tax_type = "VALUE";
      break;
    case 3:
      tax_type = "ICO";
      break;
  }
  //buscar TAXED
  let tax_classification = "TAXED";
  switch (row.clasificacion_tributaria) {
    case 1:
      tax_classification = "TAXED";
      break;
    case 2:
      tax_classification = "EXCLUDED";
      break;
    case 3:
      tax_classification = "EXEMPT";
      break;
  }
  let product_type = "STANDARD";
  switch (row.id_tipo_producto) {
    case 1:
      product_type = "STANDARD";
      break;
    case 2:
      product_type = "COMPOUND";
      break;
  }
  if (cyclic) {
    product_type = "STANDARD";
    row.presentaciones = null;
    row.configuracion_dinamica = null;
  }
  row.sku = row.sku === null ? row.id_producto : row.id_producto;
  row.sku = row.sku.toString().trim();
  row.sku = row.sku === "" ? row.id_producto : row.id_producto;
  let obj = {
    id_product: row.id_producto, //id de producto
    name: row.nombre, //nombre producto
    sku: row.sku.toString(),
    barcode: row.codigo_barras,
    stock:
      redondeo(parseFloat(row.existencias), 2) < 0
        ? 0
        : redondeo(parseFloat(row.existencias), 2), //existencias validar
    brand: row.nombre_marca, //marca
    unit_price: parseFloat(row.precio_venta_online), //precio unitario sin impuestos
    total_price: ajusteDinero(parseFloat(total_price)), //precio total con impuestos +estampilla+ impuestos al consumo departamental validar
    purchase_price: ajusteDinero(parseFloat(row.precio_compra)),
    cost: parseFloat(row.costo),
    stock_min: parseFloat(row.stock_minino),
    stock_max: parseFloat(row.stock_maximo),
    warehouse_location: row.ubicacion, //ubicacion de la bodega
    is_active: row.es_activo == 1 ? true : false, //si esta activo
    online_store: row.mostrar_tienda_linea == 1 ? true : false, //si se puede vender en tienda online
    tax: {
      tax: parseFloat(row.valor_impuesto), //porcentaje de impuestos
      name_tax: parseFloat(row.nombre_impuesto), //name tax
      tax_value: parseFloat(total_impuestos_tax), //valor total de impuestos segun tax
      departmental_consumption_tax: parseFloat(row.total_impoconsumo), //valor de impuestos de licores
      stamp_tax: parseFloat(row.total_estampilla), //valor de impuesto de estanpillas
      tax_type: tax_type, //naturaleza del impuesto 1=IMPUESTO/IVA(TAX_STANDARD),3=ICO/IMPOCONSUMO(ICO),2=VALOR/BOLSA (VALUE)
      tax_classification: tax_classification, //clasificacion tributaria 1=Gravado(taxed),3=Exento(Exempt),2=Excluido (excluded)
    },
    product_type: product_type, //tipo de producto 1=Estandar(Standard),2=Compuesto/Ingredientes(Compound),//PRESENTATION
    id_branch: data.id_branch, //id de sucursal
    name_branch: rows_sucursal.nombre_sucursal, //nombre de sucursal
    catalog: data.catalog,
    category: name_category, //nombre categoria
    subcategory: name_subcategory, //nombre subcategoria
    supplier: row.nombre_proveedor, //nombre proveedor
    identification_number_supplier: row.identificacion_proveedor, //identificacion de proveedor
    unit_measurement: row.unidad_medida, //unidadad de medida
    note: row.nota, //nota del producto o descripcion
    code_health_registration: row.invima, //codigo invima o registro sanitario
    inventory_control:
      row.controla_inventario_tienda_linea === 1 ? true : false, //realiza control de inventario si es true no dejar vendar sin existenacia y si es false dejar vender sin existencias
    is_service: row.es_servicio === 1 ? true : false, //true es un servicio/ false es un producto de inventario
    url_imagen: url_imagen,
    base64_imagen: url_base64,
    configuration_compound_dynamic: null, //configuracion de compuesto dinamica
    configuration_compound: null, //configuracion de compuesto de ingredientes solo para chequiar inventario o que insumos tiene una enchata ejemplo
    //presentations maneja el formato de venta de un producto
    presentations: null, //solo aplica si es producto PRESENTATION y esta variable es diferente a null, para el manejo de productos que se descomponen ejemplo caja de huevos se descompone en media canasta de huevo / caja de medicamento/sobre de medicamento
    sell_only_presentation: row.vender_solo_presentacion == 1 ? true : false, //si ahi presentaciones, y si es tru solo se venden las presentaciones
  };
  //falta costos
  //organizar compuesto
  if (obj.product_type === "COMPOUND") {
    if (row.configuracion_dinamica === null) {
      obj.product_type = "STANDARD";
      //sacar ingredientes
      //  obj.configuration_compound = await $.get_data_compound(id_company, data, row.id_producto, rows_sucursal, rows_categoria, rows_imagen);
    } else {
      //configuration_compound ejemplo

      row.configuracion_dinamica = JSON.parse(row.configuracion_dinamica);
      obj.configuration_compound = [];
      obj.configuration_compound_dynamic = [];
      for (const conf of row.configuracion_dinamica) {
        let modelo = {
          title: conf.titulo,
          multiple_choices:
            conf.permitirMarcarMultiplesOpciones == 1 ? true : false, //permitirMarcarMultiplesOpciones aplica solo si type es opcion_multiple, este permite que cada opcion se puede seleccionar mas cantidades
          maximum_options: parseInt(conf.cantidad_opciones), //cantidad_opciones
          minimum_options: parseInt(conf.cantidad_opciones_minima), //cantidad_opciones_minima
          order: conf.orden, //orden que se muestra las opciones
          type:
            conf.tipo === "opcion"
              ? "option"
              : "option_multiple" /*lista de opciones opcion(option)/opcion_multiple(option_multiple)*/,
          options: [],
        };
        for (const opcion of conf.opciones) {
          let product = await $.get_data_product_id(
            id_company,
            data,
            opcion.id_producto,
            rows_sucursal,
            rows_categoria,
            rows_imagen,
          );
          modelo.options.push({
            product: product[0], //traer detalle del producto
            price: ajusteDinero(parseFloat(opcion.precio)), //precio adicional si la selecciona validar
            id_product: opcion.id_producto,
            quantity:
              redondeo(parseFloat(opcion.cantidad), 2) < 0
                ? 0
                : redondeo(parseFloat(opcion.cantidad), 2), //cantidad de item que saca del inventario validar
            alias: opcion.alias === undefined ? "" : opcion.alias, //nombre alterno a mostrar si esta asignado muestro este y no el nombre del item
          });
        }
        obj.configuration_compound_dynamic.push(modelo);
      }
      //sacar ingredientes
      obj.configuration_compound = await $.get_data_compound(
        id_company,
        data,
        row.id_producto,
        rows_sucursal,
        rows_categoria,
        rows_imagen,
      );
    }
  }
  //falta ingredientes en compuestos para validar inventario
  if (obj.product_type === "STANDARD") {
    //manejo de presentaciones
    if (row.presentaciones === undefined) {
      row.presentaciones = null;
    }
    if (row.presentaciones !== null) {
      row.presentaciones = JSON.parse(row.presentaciones);
      obj.product_type = "PRESENTATION";
      obj.presentations = [];
      let index_p = 0;
      for (const presentacion of row.presentaciones) {
        let modelo = {
          id: index_p,
          name: presentacion.presentacion,
          favorite: presentacion.favorito == 1 ? true : false, //lo muestra de primera
          barcode: presentacion.codigoBarras, //codigo de barras del item
          equivalence: presentacion.equivalencia, //valor facion de equivalencia ejemplo cantidad de unidades del padres/la cantidad de unidades del paquete a formar.
          price_variation: [], //lista de precios por cantidad
          //qty_from:0,//cantidad desde (maneja un precio desde un valor hasta un valor con los intervalor)
          //  qty_to:9000,//cantidad hasta (maneja un precio desde un valor hasta un valor con los intervalor)
          //  price:0//precio del intervalo
        };
        index_p++;
        for (let j = 0; j < 10; j++) {
          if (presentacion["cantDes" + (j + 1)] === undefined) {
            break;
          }
          let aux = {
            qty_from: presentacion["cantDes" + (j + 1)],
            qty_to: presentacion["cantHas" + (j + 1)],
          };
          if (
            presentacion["precio" + (j + 1) + "_online"] == 0 &&
            presentacion["precio" + (j + 1)] > 0
          ) {
            presentacion["precio" + (j + 1) + "_online"] =
              presentacion["precio" + (j + 1)];
          }
          aux.price = presentacion["precio" + (j + 1) + "_online"];
          modelo.price_variation.push(aux);
          if (presentacion["cantHas" + (j + 1)] >= 99999) {
            break;
          }
          if (presentacion["cantHas" + (j + 2)] !== undefined) {
            if (
              presentacion["cantHas" + (j + 1)] >
              presentacion["cantHas" + (j + 2)]
            ) {
              break;
            }
          }
        }
        obj.presentations.push(modelo);
      }
    }
  }
  return obj;
};
$.get_category = async (id_company) => {
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);

    let SQlCategoria = objGestorSQL.getSqlNombre(
      "integrador_tienddi",
      "list_categorias",
    );
    return await conn.query2(SQlCategoria, {});
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};
$.get_url_store_cuenti = async (id_company, data) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL = objGestorSQL.getSqlNombre(
      "integrador_tienddi",
      "get_url_tienddi",
    );
    const rows = await conn.query2(SQL, {
      id_company: id_company,
      id_branch: data.id_branch,
    });
    return rows;
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
function textoBusqueda(valor) {
  if (valor === undefined || valor === null) {
    return "";
  }
  return String(valor).trim();
}
function terminoLike(valor) {
  return valor.replace(/[\\%_]/g, (ch) => "\\" + ch);
}
$.buscar_empresa = async (data = {}) => {
  const idTexto = textoBusqueda(data.id_empresa);
  const email = textoBusqueda(data.email_documentos ?? data.email);
  const telefono = textoBusqueda(data.telefono);
  const nombre = textoBusqueda(data.nombre_empresa);
  let sentencia = "";
  let params = null;
  let cache = "";
  if (idTexto) {
    const id = Number(idTexto);
    if (!Number.isSafeInteger(id) || id <= 0) {
      return [];
    }
    sentencia = "buscar_empresa_id";
    params = { id_empresa: id };
    cache = "cache_buscar_empresa_id_" + id;
  } else if (email) {
    sentencia = "buscar_empresa_email";
    params = { email: email };
    cache = "cache_buscar_empresa_email_" + email.toLowerCase();
  } else if (telefono) {
    sentencia = "buscar_empresa_telefono";
    params = { telefono: telefono };
    cache = "cache_buscar_empresa_telefono_" + telefono;
  } else if (nombre) {
    sentencia = "buscar_empresa_nombre";
    params = { nombre: terminoLike(nombre) };
    cache = "cache_buscar_empresa_nombre_" + nombre.toLowerCase();
  } else {
    return [];
  }
  const data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL = objGestorSQL.getSqlNombre("integrador_tienddi", sentencia);
    const rows = await conn.query2(SQL, params);
    await $.storeInCache(cache, rows, 3 * 60 * 60);
    return rows;
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};

/*************  ✨ Codeium Command ⭐  *************/
/**
 * Exports data to an Excel file and returns it as a base64 string.
 *
 * This function takes an array of objects as input, where each object represents a row
 * of data. The keys of the first object are used as column headers in the Excel file.
 * The data is written to a worksheet named 'Datos'.
 *
 * @param {Array<Object>} data - An array of objects representing the data to be exported.
 * Each object should have consistent keys as they are used for column headers.
 *
 * @returns {Promise<string>} - A promise that resolves to a base64 encoded string
 * representing the Excel file. If the data array is empty, the function logs an error
 * and returns undefined.
 *
 * @throws Will log an error if there is an issue writing the Excel file to a buffer.
 */

/******  7f541aa9-7ea0-47b6-b872-c1f46d43826b  *******/
async function exportarAExcel(data) {
  const ExcelJS = require("exceljs");
  // Crear un nuevo libro de trabajo
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Datos");

  if (data.length === 0) {
    console.error("El array de datos está vacío.");
    return;
  }

  // Obtener los encabezados de las columnas a partir de las claves del primer objeto
  const columnas = Object.keys(data[0]).map((key) => ({ header: key, key }));

  // Asignar las columnas al worksheet
  worksheet.columns = columnas;

  // Agregar las filas de datos
  data.forEach((item) => {
    worksheet.addRow(item);
  });

  // Guardar el archivo Excel
  try {
    const buffer = await workbook.xlsx.writeBuffer();
    return buffer.toString("base64");
  } catch (error) {
    console.error("Error al guardar el archivo Excel:", error);
  }
}
$.getMetricas = async (id_company, data) => {
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);

    let SQL = `SELECT cl2.id_tipo_cliente,t.medio_pago,d.JSON,cl2.ciudad,cl2.departamento,cl2.pais,cl2.alias,cl.id_cliente AS id_proveedor,cl2.direccion,
        d.id_producto,d.json,d.descripcion,
        d.cantidad-ABS(cantidad_develta) AS 'cantidad',
        (total/cantidad)*(cantidad-ABS(cantidad_develta))  AS total_neto,
        ps.costo as costo_actual,
        (d.costo/cantidad)*(cantidad-ABS(cantidad_develta)) AS costo,
        t.id_transacion,d.fecha_registro,t.n_transacion,t.nFactura,d.equivalencia,d.presentacion,cl2.identificacion,cl2.nombre_cliente,
        emp.nombre_completo AS empleado,cl.nombre_cliente AS provedor,cat.nombre_categoria,
        mar.nombre_marca,t.numeracion,p.sku,d.precio_venta
        FROM transacion_encabezado t
        INNER JOIN transacion_detalle d
        ON (t.id_transacion=d.id_transacion)
        INNER JOIN inv_producto p ON (p.id_producto=d.id_producto)
        INNER JOIN inv_producto_sucursal ps ON (ps.id=d.id_producto_sucursal)
        LEFT JOIN adm_impuestos adm ON(adm.id_impuesto=ps.id_impuesto)
        INNER JOIN adm_cliente cl ON(cl.id_cliente=ps.id_proveedor)
        INNER JOIN adm_cliente cl2 ON(cl2.id_cliente=t.id_cliente)
        INNER JOIN inv_categoria cat ON(cat.id_categoria=p.id_categoria)
        INNER JOIN inv_marca mar ON(mar.id_marca=p.id_marca)
        LEFT JOIN adm_empleados emp ON(emp.id_empleado=t.id_empleado)
        LEFT JOIN adm_empleados vend ON(vend.id_empleado=t.id_vendedor)
        WHERE t.tipoDocumento IN(1,9) AND t.es_nula=0 and t.id_sucursal=1 AND (t.fecha_registro BETWEEN :fecha1 AND  :fecha2)  ;`;
    let rows = await conn.query2(SQL, data);
    for (let row_detalle of rows) {
      row_detalle.cantidad = parseFloat(row_detalle.cantidad);
      row_detalle.total_neto = parseFloat(row_detalle.total_neto);
      row_detalle.costo = parseFloat(row_detalle.costo);
      row_detalle.costo_actual = parseFloat(
        row_detalle.costo_actual * row_detalle.cantidad,
      );
    }
    let base64String = await exportarAExcel(rows);
    return base64String;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};
$.storeInCache = async function (cacheName, object, ttlInSeconds) {
  try {
    //validar cache
    var config = {
      method: "post",
      timeout: 1000 * 10, // Wait for 3 seconds
      url: process.env.url_api_cache_redis + "/api/v1/storeInCache",
      headers: {
        "Content-Type": "application/json",
      },
      data: {
        cacheName: cacheName,
        object: object,
        ttlInSeconds: ttlInSeconds,
      },
    };
    const resp = await axios(config);
    // console.log(resp.data);
    return resp.data;
  } catch (err) {
    // Handle Error Here
    console.error(err);
    return null;
  }
};
$.getFromCache = async function (cacheName) {
  try {
    //validar cache
    var config = {
      method: "post",
      timeout: 1000 * 10, // Wait for 3 seconds
      url: process.env.url_api_cache_redis + "/api/v1/getFromCache",
      headers: {
        "Content-Type": "application/json",
      },
      data: {
        cacheName: cacheName,
      },
    };
    const resp = await axios(config);
    // console.log(resp.data);
    if (resp.data.type == 0) {
      return null;
    } else {
      if (resp.data.message === null) {
        return null;
      } else {
        return resp.data.message;
      }
    }
  } catch (err) {
    // Handle Error Here
    console.error(err);
    return null;
  }
};

function isNonZeroNumber(v) {
  return v != null && isFinite(v) && Number(v) !== 0;
}

function imputeAvgPrice(rows) {
  // Asegúrate de que vengan ordenados por fecha ascendente (ds)
  // rows.sort((a,b) => new Date(a.ds) - new Date(b.ds));

  // 1) Forward fill: usar el anterior ≠ 0
  let last = null;
  for (let i = 0; i < rows.length; i++) {
    const v = Number(rows[i].avg_price);
    if (isNonZeroNumber(v)) {
      last = v;
    } else if (last != null) {
      rows[i].avg_price = last;
    }
  }

  // 2) Backward fill: para los que quedaron al inicio sin anterior ≠ 0
  let next = null;
  for (let i = rows.length - 1; i >= 0; i--) {
    const v = Number(rows[i].avg_price);
    if (isNonZeroNumber(v)) {
      next = v;
    } else if (next != null) {
      rows[i].avg_price = next;
    }
  }

  return rows;
}

$.getMetricas_producto = async (id_company, data) => {
  let conn = null;
  try {
    let cache =
      "cache_serie_tiempo_" +
      id_company +
      "_" +
      data.id_sucursal +
      "_" +
      data.id_producto +
      "_" +
      data.meses_antes;
    let row = null;
    let data_cache = await $.getFromCache(cache);
    if (data_cache === null) {
      conn = await objGestorBd.getConnectionEmpresa(id_company);
      let SQL_fechaMinima = `SELECT MIN(dt.fecha_registro) FROM transacion_detalle dt INNER JOIN transacion_detalle_ads da ON(da.id_detalle_transacion=dt.id_detalle_transacion)  
        WHERE  dt.id_producto=:id_producto AND da.id_sucursal=:id_sucursal AND da.es_nulo=0 AND da.tipo_documento IN(1,9) LIMIT 1;`;
      row = await conn.query2(SQL_fechaMinima, data);
      let fecha_minima = null;
      if (row.length > 0) {
        fecha_minima = row[0]["MIN(dt.fecha_registro)"];
      }

      //arreglar esto debemos garantizar eld escuento del dia realpath, montar bn y con cache para dejarlo listo
      //agregar variable si e spromocion con una variable exogena
      // Obtén la fecha actual
      const fechaActual = new Date();

      // Resta los meses a la fecha actual
      // La función setMonth se encarga de ajustar el año si es necesario.
      fechaActual.setMonth(fechaActual.getMonth() - parseInt(data.meses_antes));

      // Asigna la fecha modificada a la variable fecha_corte
      const fecha_corte = fechaActual;

      console.log("Fecha de corte:", fecha_corte);

      let SQL = `SELECT mes AS fecha,MONTH(mes)AS mes, DAY( dia )AS dia,SUM(ROUND (cantidad,2)) AS cantidad,
            SUM(ROUND (total_price,2)) AS total_price,
            (ROUND (avg_price,2)) AS avg_price,
            (ROUND (avg_discount,2)) AS avg_discount,
            SUM(ROUND (num_promotions,2)) AS num_promotions,
            SUM(ROUND (num_discounts,2)) AS num_discounts   FROM(
            SELECT  d._date AS mes,d._date AS dia,
            ROUND(SUM(dt.cantidad-dt.cantidad_develta),2) AS cantidad,

            ROUND(SUM((dt.total/(dt.cantidad))*(dt.cantidad-dt.cantidad_develta)),2) AS total_price,
            -- promedio real de precios dia
            ROUND(SUM((dt.total/(dt.cantidad))*(dt.cantidad-dt.cantidad_develta))/(SUM(dt.cantidad-dt.cantidad_develta)),2) AS avg_price,
            ROUND(SUM(((dt.descuento_valor/(dt.cantidad))*(dt.cantidad-dt.cantidad_develta)))/(SUM(dt.cantidad-dt.cantidad_develta)),2) AS avg_discount,
            SUM(dt.es_promocion) AS num_promotions,
            --  Aquí cuentas las veces que descuento_valor > 0
            SUM(CASE WHEN dt.descuento_valor > 0 THEN 1 ELSE 0 END) AS num_discounts

            FROM transacion_detalle dt
            INNER JOIN j4pro_aux.dimdate d ON(dt.DateKey_hora=d.DateKey_hora)
            INNER JOIN transacion_detalle_ads da ON(da.id_detalle_transacion=dt.id_detalle_transacion) WHERE da.id_sucursal=:id_sucursal AND da.es_nulo=0 AND da.tipo_documento IN(1,9) AND dt.id_producto=:id_producto AND 
            d._date >= DATE_SUB(CURDATE(), INTERVAL :meses_antes MONTH) AND d._date <= DATE_SUB(CURDATE(), INTERVAL 1 DAY) :fecha_minima
            GROUP BY d._day
            UNION ALL
            SELECT d._date AS mes,d._date AS dia,0 AS cantidad,0 AS total_price,
            0 AS avg_price,0 AS avg_discount,0 AS num_promotions,0 AS num_discounts   FROM j4pro_aux.dimdate d WHERE d._hour=0 AND 
            d._date >= DATE_SUB(CURDATE(), INTERVAL :meses_antes MONTH) AND d._date <= DATE_SUB(CURDATE(), INTERVAL 1 DAY) :fecha_minima
            GROUP BY d._day
            )d GROUP BY d.dia ORDER BY fecha;`;

      if (fecha_minima != null) {
        if (fecha_minima <= fecha_corte) {
          SQL = SQL.replaceAll(":fecha_minima", "");
        } else {
          const fechaMinimaFormateada = fecha_minima
            .toISOString()
            .split("T")[0];
          SQL = SQL.replaceAll(
            ":fecha_minima",
            "AND d._date>='" + fechaMinimaFormateada + "'",
          );
        }
      } else {
        SQL = SQL.replaceAll(":fecha_minima", "");
      }
      row = await conn.query2(SQL, data);

      for (let row_detalle of row) {
        // row_detalle.costo = parseFloat(row_detalle.costo);
        // row_detalle.precio_venta_neto = parseFloat(row_detalle.precio_venta_neto);
        //row_detalle.precio_unitario = parseFloat(row_detalle.precio_unitario);
        //row_detalle.cantidad = parseFloat(row_detalle.cantidad);

        row_detalle.y = parseFloat(row_detalle.cantidad);

        row_detalle.total_price =
          row_detalle.total_price === null ? 0 : row_detalle.total_price;
        row_detalle.avg_price =
          row_detalle.avg_price === null ? 0 : row_detalle.avg_price;
        row_detalle.avg_discount =
          row_detalle.avg_discount === null ? 0 : row_detalle.avg_discount;
        row_detalle.num_discounts =
          row_detalle.num_discounts === null ? 0 : row_detalle.num_discounts;
        row_detalle.num_promotions =
          row_detalle.num_promotions === null ? 0 : row_detalle.num_promotions;
        row_detalle.total_price2 =
          row_detalle.total_price2 === null ? 0 : row_detalle.total_price2;

        row_detalle.avg_price = parseFloat(row_detalle.avg_price);
        row_detalle.total_price = parseFloat(row_detalle.total_price);
        row_detalle.avg_discount = parseFloat(row_detalle.avg_discount);
        row_detalle.num_promotions = parseInt(row_detalle.num_promotions);
        row_detalle.num_discounts = parseInt(row_detalle.num_discounts);

        row_detalle.ds = row_detalle.fecha;
        delete row_detalle.fecha;
        delete row_detalle.cantidad;
        delete row_detalle.costo;
        delete row_detalle.precio_venta_neto;
        delete row_detalle.precio_unitario;
        delete row_detalle.mes;
        delete row_detalle.dia;
        row_detalle.promotions_flag = 0;
        row_detalle.discounts_flag = 0;
        if (row_detalle.num_discounts > 0) {
          row_detalle.discounts_flag = 1;
        }
        if (row_detalle.num_promotions > 0) {
          row_detalle.promotions_flag = 1;
        }
      }
      //row = imputeAvgPrice(row);
      await $.storeInCache(cache, row, (ttlInSeconds = 86400));
    } else {
      row = data_cache;
    }
    if (data.export_excel == 1) {
      let base64String = await exportarAExcel(row);
      return base64String;
    } else {
      return row;
    }
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.get_token_api = async (id_empresa) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL = "SELECT api FROM empresas WHERE id_empresa=:id_empresa;";
    const rows = await conn.query2(SQL, { id_empresa: id_empresa });
    return rows[0].api;
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.registrar_intencion_pago_cuenti_pay = async (data) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL =
      "INSERT INTO boton_pago_intencion(id_empresa,id_transaccion,codigo,valor,url,x_gtm,id_sucursal,web_hook,convertir_remision_factura,id_consecutivo)VALUES(:id_empresa,:id_transaccion,:codigo,:valor,:url,:x_gtm,:id_sucursal,:web_hook,:convertir_remision_factura,:id_consecutivo);";
    await conn.query2(SQL, data);
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
var uuidv4 = function (id_empresa, tipoDocumento, id_usuario) {
  return (
    id_empresa +
    "-" +
    tipoDocumento +
    "-" +
    id_usuario +
    "-xxxxxxxx-xxxx-xxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0,
        v = c == "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    })
  );
};

$.getPaymentLink = async (data) => {
  //recuperacion de link de pago
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL =
      "SELECT id,id_empresa,id_transaccion,codigo,valor,es_activo,`url`,x_gtm,id_sucursal FROM boton_pago_intencion WHERE id_empresa=:id_empresa AND id_transaccion=:id_transaccion AND es_activo=1;";
    return await conn.query2(SQL, data);
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.getPaymentLink_codigo = async (data) => {
  //recuperacion de link de pago
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL =
      "SELECT convertir_remision_factura,id_consecutivo,id,id_empresa,id_transaccion,codigo,valor,es_activo,`url`,x_gtm,id_sucursal,web_hook,pago_ejecutado FROM boton_pago_intencion WHERE codigo=:codigo and es_activo=1;";
    return await conn.query2(SQL, { codigo: data });
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.getPaymentLink_codigo_pagado = async (data) => {
  //recuperacion de link de pago
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL =
      "SELECT convertir_remision_factura,id_consecutivo,id,id_empresa,id_transaccion,codigo,valor,es_activo,`url`,x_gtm,id_sucursal,web_hook,pago_ejecutado FROM boton_pago_intencion WHERE codigo=:codigo and pago_ejecutado=1;";
    return await conn.query2(SQL, { codigo: data });
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.pago_ejecutadoPaymentLink = async (data) => {
  //recuperacion de link de pago
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL = "UPDATE boton_pago_intencion SET pago_ejecutado=1 WHERE id=:id;";
    return await conn.query2(SQL, data);
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.deletePaymentLink = async (data) => {
  //recuperacion de link de pago
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL = "UPDATE boton_pago_intencion SET es_activo=0 WHERE id=:id;";
    return await conn.query2(SQL, data);
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.dispararWebhook = async function (webHookUrl, payload = { type: 1 }) {
  let webhookUrl = "";

  try {
    webhookUrl = typeof webHookUrl === "string" ? webHookUrl.trim() : "";

    if (webhookUrl === "") {
      return { type: 0, message: "URL de webhook inválida" };
    }

    let urlPattern;
    try {
      urlPattern = new URL(webhookUrl);
    } catch (error) {
      return { type: 0, message: "URL de webhook inválida" };
    }

    if (urlPattern.protocol !== "http:" && urlPattern.protocol !== "https:") {
      return { type: 0, message: "URL de webhook inválida" };
    }

    await axios.post(webhookUrl, payload);
    return { type: 1, message: "Webhook enviado correctamente" };
  } catch (error) {
    console.error(
      "Error al enviar webhook: " + webhookUrl + " " + error.message,
    );
    throw new Error(
      "Error al enviar webhook: " + webhookUrl + " " + error.message,
    );
  }
};
$.createPaymentLink = async (data) => {
  try {
    data.web_hook = data.web_hook === undefined ? null : data.web_hook;

    if (
      data.convertir_remision_factura === null ||
      data.convertir_remision_factura === undefined
    ) {
      data.convertir_remision_factura = 0;
    }
    if (data.id_consecutivo === null || data.id_consecutivo === undefined) {
      data.id_consecutivo = 0;
    }
    let data_ultimo = await $.getPaymentLink(data);
    if (data_ultimo.length > 0) {
      return { type: 1, url: data_ultimo[0].url };
    }
    let token = await $.getTokenEfimero(data.id_empresa);
    //generar codigo
    data.codigo = uuidv4(
      data.id_empresa,
      data.id_transaccion,
      data.id_sucursal,
    ).replaceAll("-", "");

    let config = {
      method: "post",
      timeout: 1000 * 4, // Wait for 5 seconds
      url: "https://api-cuenti-pay.cuenti.co/api/v1/createPaymentLink?withSms=0",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Auth-Token-Empresa": data.id_empresa,
        Authorization: "Bearer " + token,
      },
      data: {
        companyId: parseInt(data.id_empresa),
        branchId: parseInt(data.id_sucursal),
        name: "Pago factura " + data.n_factura,
        description: "Pago factura " + data.n_factura,
        orderId: data.codigo,
        active: true,
        country: data.country, //"CO",
        currency: data.currency, //"COP",
        domain: "https://pagos-cuenti-pay.cuenti.co",
        //"responseUrl": data.responseUrl,
        //"confirmationUrl": "https://pci0e7bcb0.execute-api.us-west-2.amazonaws.com",
        webhookUrl:
          "https://integrador-cuenti-tienddi.cuenti.co/api/v1/integration-free/webhookCuentiPay/" +
          data.codigo,
        param1: "test",
        param2: "",
        param3: "",
        param4: "",
        total: data.valor,
        subtotal: data.valor,
        shipping: 0,
        discount: 0,
        taxes: 0,
        note: "test",
        customerData: {
          fullName: data.nombre,
          email: data.email,
          phoneNumber: data.movil,
          phoneNumberPrefix: "+57",
          legalId: "test",
          legalIdType: "test",
        },
      },
    };
    const resp = await axios(config);
    data.url = resp.data.url;
    await $.registrar_intencion_pago_cuenti_pay(data);

    return { type: 1, url: resp.data.url };
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};

$.getConfigurations = async (data) => {
  try {
    let token = await $.getTokenEfimero(data.id_empresa);
    let config = {
      method: "get",
      timeout: 1000 * 4, // Wait for 5 seconds
      url: "https://admin-cuenti-pay.cuenti.co/api/v1/information/getConfigurations",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Auth-Token-Empresa": data.id_empresa,
        "x-auth-id-sucursal": data.id_sucursal,
        Authorization: "Bearer " + token,
      },
    };
    const resp = await axios(config);

    return { type: 1, data: resp.data };
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};

$.getPlanEmpresa = async (id_empresa, id_plan) => {
  let conn = null;
  try {
    if (
      id_plan === undefined ||
      id_plan === null ||
      String(id_plan).trim() === ""
    ) {
      throw new Error("id_plan es requerido");
    }

    const idPlanEncoded = encodeURIComponent(id_plan);
    let cache =
      "cache_plan_empresa_" + id_empresa + "_" + idPlanEncoded + "_fe";
    let data_cache = await $.getFromCache(cache);
    if (data_cache !== null) {
      return data_cache;
    }

    let token = await $.getTokenEfimero(id_empresa);
    const resp = await axios({
      method: "get",
      timeout: 1000 * 4,
      url: `http://client-status.interna.cuenti.com/empresas/${encodeURIComponent(id_empresa)}/plan?id_plan=${idPlanEncoded}`,
      headers: {
        Accept: "application/json",
        "x-auth-token-empresa": id_empresa,
        Authorization: "Bearer " + token,
      },
    });

    conn = await objGestorBd.getPool_bases();
    const SQL = `
      SELECT id_empresa, proceso_documentacion
      FROM empresas
      WHERE id_empresa = :id_empresa
        AND proceso_documentacion IN (4, 6);
    `;
    const rows = await conn.query2(SQL, { id_empresa: id_empresa });
    const data_plan = { ...resp.data, fe: rows.length > 0 };
    await $.storeInCache(cache, data_plan, 12 * 60 * 60);
    return data_plan;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      conn.end();
    }
  }
};

$.get_token_api_get = async (id_company) => {
  let cache = "cache_token_api" + id_company;
  let data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }
  let api = await $.get_token_api(id_company);
  await $.storeInCache(cache, api, (ttlInSeconds = 1000 * 24 * 60 * 60));
  return api;
};
$.getTokenEfimero = async (id_company) => {
  try {
    let cache = "cache_token_efimero" + id_company;
    let data_cache = await $.getFromCache(cache);
    if (data_cache !== null) {
      console.log("token desde cache:" + data_cache);
      return data_cache;
    }
    let api = await $.get_token_api(id_company);
    var config = {
      method: "post",
      timeout: 1000 * 4, // Wait for 5 seconds
      url: process.env.url_generate_token + "/generate_token",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      data: {
        pass: "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI5OTM5LTIwMjIwMjE2MDAwNzAzYTQ0YWFiLTZiMzktNDk3MC1hZTQ0LTZjOThkYmIzN2QxZSIsImlhdCI6MTY2MTUzMzY2NiwiZXhwIjpudWxsfQ.FiWeGRxbGC0h2PkS5eUcmxoPib0xpVR-IHEWw5-1Rms",
        user: "cuenti",
        token: api,
      },
    };
    const resp = await axios(config);
    await $.storeInCache(cache, resp.data.token, (ttlInSeconds = 60 * 60 * 24)); //guardar por 1 dia
    console.log("token :" + JSON.stringify(resp.data));
    return resp.data.token;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};
$.getTokenEfimero2 = async (id_company) => {
  try {
    let cache = "cache_token_efimero2" + id_company;
    let data_cache = await $.getFromCache(cache);
    if (data_cache !== null) {
      console.log("token desde cache:" + data_cache);
      return data_cache;
    }
    let api = await $.get_token_api(id_company);
    var config = {
      method: "post",
      timeout: 1000 * 4, // Wait for 5 seconds
      url: process.env.url_generate_token + "/generate_token2",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      data: {
        pass: "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI5OTM5LTIwMjIwMjE2MDAwNzAzYTQ0YWFiLTZiMzktNDk3MC1hZTQ0LTZjOThkYmIzN2QxZSIsImlhdCI6MTY2MTUzMzY2NiwiZXhwIjpudWxsfQ.FiWeGRxbGC0h2PkS5eUcmxoPib0xpVR-IHEWw5-1Rms",
        user: "cuenti",
        token: api,
        identification_number: "1",
        id_empresa: id_company,
      },
    };
    const resp = await axios(config);
    await $.storeInCache(cache, resp.data.token, (ttlInSeconds = 60 * 60 * 24)); //guardar por 1 dia
    console.log("token :" + JSON.stringify(resp.data));
    return resp.data.token;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};
$.findActiveEvents = async (id_company, branchId, slug) => {
  try {
    let token = await $.getTokenEfimero(id_company);
    let cache =
      "cache_findActiveEvents_" + id_company + "_" + branchId + "_" + slug;
    let data_cache = await $.getFromCache(cache);
    if (data_cache !== null) {
      console.log("token desde cache:" + data_cache);
      return data_cache;
    }
    let data = '{\n    "branchId": ' + branchId + "\n}";
    let config = {
      method: "post",
      timeout: 1000 * 4, // Wait for 5 seconds
      url: "https://integrator-apps-api-dok.cuenti.co/api/integrations/configuration/findActiveEvents",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Auth-Token-Empresa": id_company,
        Authorization: "Bearer " + token,
      },
      data: data,
    };
    const resp = await axios(config);
    let existe_eventos = false;
    if (resp.data.data !== null) {
      if (resp.data.data.events.length > 0) {
        if (resp.data.data.events.some((e) => e.slug.includes(slug))) {
          console.log("eventos activos");
          existe_eventos = true;
        } else {
          console.log("no hay eventos activos");
          existe_eventos = false;
        }
      } else {
        console.log("no hay eventos activos");
        existe_eventos = false;
      }
    } else {
      console.log("no hay eventos activos");
      existe_eventos = false;
    }
    await $.storeInCache(cache, existe_eventos, (ttlInSeconds = 60 * 60 * 24)); //guardar por 1 dia

    return existe_eventos;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};
$.consultar_Producto_movil = async (data, id_empleado) => {
  try {
    const requestData = {
      id_sucursal: data.id_sucursal,
      tomar_precio_online: data.tomar_precio_online,
      codigo: data.codigo,
      type_match_producto: data.type_match_producto,
    };
    const cacheParams = JSON.stringify({
      id_empresa: data.id_empresa,
      id_empleado,
      ...requestData,
    });
    const cache =
      "cache_consultar_producto_movil_" +
      crypto.createHash("sha256").update(cacheParams).digest("hex");
    let data_cache = await $.getFromCache(cache);
    if (data_cache !== null) {
      return data_cache;
    }

    const token = await $.getTokenEfimero2(data.id_empresa);
    let url = "http://balancer-1.interna.cuenti.com/jServerj4ErpPro/";
    if (process.env.environment_data_base === "dev") {
      url = "http://localhost:8084/jServerj4ErpPro/";
    }

    const resp = await axios({
      method: "post",
      timeout: 1000 * 10,
      url: url + "com/j4ErpPro/server/inv/producto/consultar_Producto_movil",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "x-auth-token-empresa": data.id_empresa,
        "x-gtm": "GMT-0500",
        Authorization: "Bearer " + token,
      },
      data: requestData,
    });

    await $.storeInCache(cache, resp.data, 3 * 60 * 60);
    return resp.data;
  } catch (error) {
    console.error(error);
    throw error;
  }
};
$.checkPayment = async (codigo, id_empresa, id_sucursal) => {
  try {
    let token = await $.getTokenEfimero(id_empresa);
    let config = {
      method: "get",
      timeout: 1000 * 20, // Wait for 5 seconds
      url:
        "https://api-cuenti-pay.cuenti.co/api/v1/checkPayment?ref=" +
        codigo +
        "&companyId=" +
        id_empresa +
        "&branchId=" +
        id_sucursal +
        "&isOrderId=1",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Auth-Token-Empresa": id_empresa,
        "x-auth-id-sucursal": id_sucursal,
        Authorization: "Bearer " + token,
      },
    };
    const resp = await axios(config);

    return resp.data;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};
$.activarPagos = async (data) => {
  try {
    let token = await $.getTokenEfimero(data.id_empresa);
    let lstPagos_pendientes = await $.getPaymentLink(data);
    let lst_configuraciones;
    if (lstPagos_pendientes.length > 0) {
      //configuraciones
      lst_configuraciones = await $.getConfigurations({
        id_empresa: data.id_empresa,
        id_sucursal: lstPagos_pendientes[0].id_sucursal,
      });
      lst_configuraciones = lst_configuraciones.data.data;
    }
    let cantidad = 0;
    for (let row of lstPagos_pendientes) {
      //validar cada referencia si esta ya esta pagada
      let r = await validacionPagosCuentiPay(token, lst_configuraciones, row);
      if (r.type == 1 || r.type == 2) {
        //desactivar intenciones
        await $.deletePaymentLink({ id: row.id });
        cantidad++;
      }
    }
    return { type: 1, cantidad: cantidad };
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};
let validacionPagosCuentiPay = async function (
  token,
  lst_configuraciones,
  row,
) {
  let id_empresa = null;
  let url_emitir_fe = null;
  //validar cada referencia si esta ya esta pagada
  let r_pago = await $.checkPayment(
    row.codigo,
    row.id_empresa,
    row.id_sucursal,
  );
  if (r_pago.status == "success") {
    if (r_pago.payment.payload_extra.status_payment == "APPROVED") {
      //buscar datos de de payment_gateways
      let bank_id = 1;
      let payment_medium_id = 1;
      let cost_center_id = 1;
      let employee_id = 1;

      for (let conf of lst_configuraciones.payment_gateways) {
        if (conf.payment_gateway.code == r_pago.payment.payload_extra.gateway) {
          bank_id = conf.bank_id;
          payment_medium_id = conf.payment_method_id;
          cost_center_id = conf.cost_center_id;
          employee_id = conf.employee_id;
          break;
        }
      }
      try {
        let url =
          "http://solo-restaurantes.interna.cuenti.com/jServerj4ErpPro/com/j4ErpPro/server/api_sin_token/agregarPagoTransacionCuentiPay2";

        url_emitir_fe = `http://solo-restaurantes.interna.cuenti.com/jServerj4ErpPro/api/token/generarFacturaElectronica/${row.id_transaccion}`;

        if (process.env.environment_data_base === "dev") {
          url =
            "http://localhost:8084/jServerj4ErpPro/com/j4ErpPro/server/api_sin_token/agregarPagoTransacionCuentiPay2";
          url_emitir_fe = `http://localhost:8084/jServerj4ErpPro/api/token/generarFacturaElectronica/${row.id_transaccion}`;
        }

        if (
          row.convertir_remision_factura === null ||
          row.convertir_remision_factura === undefined
        ) {
          row.convertir_remision_factura = 0;
        }
        if (row.id_consecutivo === null || row.id_consecutivo === undefined) {
          row.id_consecutivo = 0;
        }
        id_empresa = row.id_empresa;
        // The ERP records the payment only with the API token of the body company (audit C6).
        const api_empresa = await $.get_token_api_get(row.id_empresa);
        //registramos el recibo de caja
        let config = {
          method: "post",
          timeout: 1000 * 15, // Wait for 5 seconds
          url: url,
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-Auth-Token-Empresa": row.id_empresa,
            "X-Auth-Token-api": api_empresa,
            "x-auth-id-sucursal": row.id_sucursal,
            Authorization: "Bearer " + token,
          },
          data: {
            id_empresa: row.id_empresa,
            id_sucursal: row.id_sucursal,
            transaction_id: r_pago.payment.payload_extra.transaction_id,
            id: r_pago.payment.payload_extra.id,
            id_transacion_cuenti: row.id_transaccion,
            bank_id: bank_id,
            payment_medium_id: payment_medium_id,
            employee_id: employee_id,
            cost_center_id: cost_center_id,
            amount: parseFloat(r_pago.payment.payload_extra.amount),
            x_gtm: row.x_gtm,
            gateway: r_pago.payment.payload_extra.gateway,
            activo_conversion_remision_factura: row.convertir_remision_factura,
            id_consecutivo: row.id_consecutivo,
          },
        };
        const resp = await axios(config);
        console.log(resp.data);
        return { type: 1, status: 200, message: "ok" };
      } catch (error) {
        if (error.response.status == 452) {
          return {
            type: 2,
            status: error.response.status,
            message: error.response.data.message,
          };
        } else {
          return {
            type: 0,
            status: error.response.status,
            message: error.response.data.message,
          };
        }
      } finally {
        //emitir fe
        setTimeout(async function () {
          if (url_emitir_fe === null || id_empresa === null) {
            return;
          }

          try {
            const api = await $.get_token_api(id_empresa);

            const resp_fe = await axios({
              method: "get",
              timeout: 1000 * 50,
              url: url_emitir_fe,
              headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
                "X-Auth-Token-Empresa": id_empresa,
                "X-Auth-Token-api": api,
                "x-id-empleado": 1,
                "X-gtm": "GMT-0500",
              },
            });

            console.log(resp_fe.data);
          } catch (error) {
            console.error(
              "Error al emitir factura electrónica:",
              error.response?.data || error.message,
            );
          }
        }, 1000 * 60);
        //fin de emitir fe
      }
    }
  }
};

$.webhookCuentiPay = async (_data, codigo) => {
  try {
    console.log(_data);
    console.log("codigo:" + codigo);
    let data = await $.getPaymentLink_codigo(codigo);
    if (data.length > 0) {
      data = data[0];
      let token = await $.getTokenEfimero(data.id_empresa);
      let lstPagos_pendientes = [data];
      let lst_configuraciones;
      if (lstPagos_pendientes.length > 0) {
        //configuraciones
        lst_configuraciones = await $.getConfigurations({
          id_empresa: data.id_empresa,
          id_sucursal: lstPagos_pendientes[0].id_sucursal,
        });
        lst_configuraciones = lst_configuraciones.data.data;
      }
      //validar cada referencia si esta ya esta pagada
      let r = await validacionPagosCuentiPay(
        token,
        lst_configuraciones,
        lstPagos_pendientes[0],
      );
      //   r = { type: 1 };
      if (r.type == 1 || r.type == 2) {
        //desactivar intenciones
        await $.pago_ejecutadoPaymentLink({ id: lstPagos_pendientes[0].id });
        await $.deletePaymentLink({ id: lstPagos_pendientes[0].id });
        //lamar a $.dispararWebhook
        //lamar a $.dispararWebhook
        let data_pagada = await $.getPaymentLink_codigo_pagado(codigo);
        if (data_pagada.length > 0) {
          data_pagada = data_pagada[0];
          if (
            data_pagada.web_hook !== null &&
            data_pagada.web_hook !== undefined
          ) {
            const resultado = await $.dispararWebhook(data_pagada.web_hook, {
              type: 1,
            });
            console.log(resultado);
          }
        }
        return { type: 1 };
      } else {
        return r;
      }
    } else {
      //lamar a $.dispararWebhook
      let data_pagada = await $.getPaymentLink_codigo_pagado(codigo);
      if (data_pagada.length > 0) {
        data_pagada = data_pagada[0];
        if (
          data_pagada.web_hook !== null &&
          data_pagada.web_hook !== undefined
        ) {
          const resultado = await $.dispararWebhook(data_pagada.web_hook, {
            type: 1,
          });
          console.log(resultado);
        }
      }
      return { type: 1 };
    }
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};

$.get_conf_modulos_sucursal = async (id_company, id_sucursal) => {
  let cache = "cache_conf_modulos_sucursal_" + id_company + "_" + id_sucursal;
  let data_cache = await $.getFromCache(cache);
  let r = null;
  if (data_cache === null) {
    let conn = null;
    try {
      conn = await objGestorBd.getConnectionEmpresa(id_company);
      let SQL =
        "SELECT conf_modulos FROM adm_sucursal WHERE  id_sucursal=:id_sucursal;";
      r = await conn.query2(SQL, { id_sucursal: id_sucursal });
      return r[0].conf_modulos;
    } catch (error) {
      console.error(error);
      throw error;
    } finally {
      if (conn !== null) {
        console.log("cierre conexion " + conn.threadId);
        // conn.end();
        conn.release(); //release to pool
      }
      await $.storeInCache(cache, r[0].conf_modulos, (ttlInSeconds = 60 * 60)); //cache por 1 hora
    }
  } else {
    return data_cache;
  }
};
$.get_id_sucursal_documento = async (
  id_company,
  id_documento,
  tipo_documento,
) => {
  const tipoDocumento = String(tipo_documento);
  let SQL;
  let parametros;

  if (["1", "9", "7"].includes(tipoDocumento)) {
    SQL =
      "SELECT id_sucursal FROM transacion_encabezado WHERE id_transacion=:id_transacion;";
    parametros = { id_transacion: id_documento };
  } else if (["5", "4", "8"].includes(tipoDocumento)) {
    SQL =
      "SELECT id_sucursal FROM vent_documento WHERE id_documento=:id_documento;";
    parametros = { id_documento: id_documento };
  } else {
    return 0;
  }

  const cache =
    "cache_id_sucursal_documento_" +
    id_company +
    "_" +
    tipoDocumento +
    "_" +
    id_documento;
  const data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }

  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    const rows = await conn.query2(SQL, parametros);
    const id_sucursal =
      rows.length > 0 &&
      rows[0].id_sucursal !== null &&
      rows[0].id_sucursal !== undefined
        ? rows[0].id_sucursal
        : 0;
    await $.storeInCache(cache, id_sucursal, 60 * 60);
    return id_sucursal;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.release();
    }
  }
};
$.get_conf_modulos_sucursal_generarQr_url_dian = async (
  id_company,
  id_sucursal,
) => {
  let conf_modulos = await $.get_conf_modulos_sucursal(id_company, id_sucursal);
  let generarQr_url_dian = false;
  if (conf_modulos !== null && conf_modulos !== undefined) {
    try {
      conf_modulos = JSON.parse(conf_modulos);
      if (
        conf_modulos.generarQr_url_dian !== undefined &&
        conf_modulos.generarQr_url_dian !== null
      ) {
        generarQr_url_dian = conf_modulos.generarQr_url_dian;
      }
    } catch (error) {
      console.error(error);
    }
  }
  if (generarQr_url_dian == 0) {
    generarQr_url_dian = false;
  }
  if (generarQr_url_dian == 1) {
    generarQr_url_dian = true;
  }
  return { type: 1, generarQr_url_dian: generarQr_url_dian };
};

function getRandomInt(min, max) {
  return Math.floor(Math.random() * (max - min)) + min;
}

let generarMarcaUnica = function (id_empresa, id_usuario) {
  return (
    id_empresa.toString() +
    id_usuario.toString() +
    new Date().getYear().toString() +
    (new Date().getMonth() + 1).toString() +
    new Date().getDate().toString() +
    new Date().getHours().toString() +
    new Date().getMinutes().toString() +
    new Date().getSeconds().toString() +
    new Date().getMilliseconds().toString() +
    getRandomInt(1, 9999).toString()
  );
};
// Alfabetos
const __B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const __B64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const __B6432 = "abcdefghijklmnopqrstuvwxyz0123456789";

// Muestreo sin sesgo usando Web Crypto
function randomBase(alphabet, len) {
  const base = alphabet.length;
  const out = [];
  const max = 256 - (256 % base); // rechazo para evitar sesgo
  const buf = new Uint8Array(len * 2);
  let i = buf.length; // fuerza refill al inicio

  while (out.length < len) {
    if (i >= buf.length) {
      crypto.getRandomValues(buf);
      i = 0;
    }
    const v = buf[i++];
    if (v < max) out.push(alphabet[v % base]);
  }
  return out.join("");
}

function uuidv4_corto(
  id_empresa,
  tipoDocumento,
  id_usuario,
  {
    len = 6, // 10 chars ≈ 60 bits
    alphabet = __B6432, // o B64URL
    includeSeconds = false, // false => 6 hex; true => 8 hex
    date = new Date(), // usa hora local
  } = {},
) {
  const sufijo = randomBase(alphabet, len);
  //const tHex = secondsHexToday(date); // 24 o 32 bits
  //return `${id_empresa}-${tipoDocumento}-${id_usuario}-${sufijo}-${tHex}`;
  return `${id_empresa}-${tipoDocumento}-${id_usuario}-${sufijo}-${getRandomInt(1, 9999).toString()}`;
}
let esPlacaMoto = function (placa = "") {
  placa = placa.trim().toUpperCase();

  // motos: 3 letras + 2 números  (ej: ABC12)
  // o     : 3 letras + 2 números + 1 letra (ej: ABC12A)
  return /^[A-Z]{3}\d{2}[A-Z]?$/.test(placa);
};

$.registrarIngresovehiculo = async (
  id_company,
  token,
  id_sucursal,
  id_empleado,
  data,
) => {
  try {
    let url = "http://balancer-1.interna.cuenti.com/jServerj4ErpPro/";
    if (process.env.environment_data_base === "dev") {
      url = "http://localhost:8084/jServerj4ErpPro/";
    }
    let codigo_unico = generarMarcaUnica(id_company, id_empleado);
    let codeUnicoQr = uuidv4_corto(id_company, 10, id_empleado, {
      len: 8, // 10 chars ≈ 60 bits
      alphabet: __B6432, // o B64URL
      includeSeconds: true, // false => 6 hex; true => 8 hex
      date: new Date(), // usa hora local
    });
    let direccion = "A"; //A es si es un carro, M es moto vamos a identificar si es moto ejemplo placa moto JQX73E
    if (esPlacaMoto(data.plate)) {
      direccion = "M";
    }
    let config = {
      method: "POST",
      timeout: 1000 * 10, // Wait for 5 seconds
      url: url + "com/j4ErpPro/server/transacion/grabardocumentosTransacion",
      headers: {
        "Content-Type": "application/json",
        "x-auth-token-empresa": id_company,
        "x-gtm": "GMT-0500",
        Authorization: token,
      },
      data: [
        {
          descuento_global: 0,
          bodega_destino: null,
          activar_factura_electronica_pos: 0,
          id_canal: 1,
          domicilio: 0,
          orden_compra: null,
          id_pedido_tienda: null,
          id_banco_tienda: null,
          pago_relizado_tienda: 0,
          total_estampilla: 0,
          total_impoconsumo: 0,
          turno: null,
          tiempo_aprox_prestamo: null,
          total_gastos_orden_servicios: null,
          marca: null,
          retenciones: [],
          id_cliente_contacto: null,
          codeUnicoQr: codeUnicoQr,
          encabezado: "",
          propinaManual: false,
          iva_sobre_utilidad: false,
          porAdmi: 0,
          porImprovis: 0,
          porUtilidad: 0,
          editar_transacion: false,
          id_lista_precio: null,
          json_fecha: null,
          firmaEmail: "",
          mensajeMail: "",
          anticipos: [],
          esTransacionParqueadero: 0,
          compraRemision: "0",
          propina: 0,
          email: "",
          empresa: "",
          correoEnvia: "",
          descuento: 0,
          tipoDocumento: 10,
          nFactura: "",
          id_cliente: -1,
          id_sucursal: id_sucursal,
          id_bodega: 0,
          id_documento: null,
          id_vendedor: null,
          id_empleado: id_empleado,
          id_consecutivo: 0,
          nota: "",
          total_neto: 0,
          total_impuestos: 0,
          total_sin_impuestos: 0,
          objClienteMini: {
            nombre_cliente: data.plate,
            identificacion: data.plate,
            telefono1: "",
            email1: "",
            id: 0,
            direccion: direccion,
            id_tipo_persona: 1,
          },
          numero_mesa: null,
          id_mesa: null,
          es_valet_parking: 0,
          codigo_unico: codigo_unico,
        },
      ],
    };
    const resp = await axios(config);

    return resp.data[0];
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};

$.validarSarlidaVh = async (id_company, id_sucursal, placa) => {
  let conn = null;
  let min_gratis = 0;
  let placa_excepcion = false;
  try {
    //validar si esta en tiempo de gracias
    let conf_modulos = await $.get_conf_modulos_sucursal(
      id_company,
      id_sucursal,
    );
    if (conf_modulos !== null && conf_modulos !== undefined) {
      try {
        conf_modulos = JSON.parse(conf_modulos);
        //validar si la placa esta en la lista de excepciones
        try {
          if (
            conf_modulos.placas_excepciones !== undefined &&
            conf_modulos.placas_excepciones !== null
          ) {
            for (let i = 0; i < conf_modulos.placas_excepciones.length; i++) {
              if (
                conf_modulos.placas_excepciones[i].p.trim().toUpperCase() ==
                placa.trim().toUpperCase()
              ) {
                placa_excepcion = true;
                //return { type: 1, retorno: 'I-' + 0 };
                break;
              }
              if (i > 100) {
                break;
              }
            }
          }
        } catch (error) {
          console.error(error);
        }
        //fin validar si la placa esta en la lista de excepciones

        if (
          conf_modulos.reglas_gratis !== undefined &&
          conf_modulos.reglas_gratis !== null
        ) {
          try {
            // Obtener día actual en formato de la regla: D, L, M, MI, J, V, S
            const diasReglas = ["D", "L", "M", "MI", "J", "V", "S"];
            const diasSemanaMoment = [0, 1, 2, 3, 4, 5, 6]; // Domingo a Sábado
            let hoy = moment();
            let indexDia = hoy.day(); // Domingo: 0, Lunes:1,...
            let diaActual = diasReglas[indexDia];

            // Buscar la regla del día actual
            let reglaDia = null;
            if (Array.isArray(conf_modulos.reglas_gratis)) {
              reglaDia = conf_modulos.reglas_gratis.find(
                (r) => r.dia === diaActual && r.aplica === true,
              );
            }

            if (reglaDia) {
              // Obtener hora actual en minutos desde medianoche
              let ahora = hoy.hours() * 60 + hoy.minutes();
              let horaInicio = parseInt(reglaDia.hora_inicio_gratis) || 0;
              let horaFin = parseInt(reglaDia.hora_fin_gratis) || 0;
              // Si la franja de horas es 0-0 se asume todo el día
              let enRango = false;
              if (horaInicio === 0 && horaFin === 0) {
                enRango = true;
              } else {
                // hora_inicio_gratis y hora_fin_gratis están en formato hora decimal (7 = 7:00am, 16 = 16:00, etc.)
                horaInicio = horaInicio * 60; // a minutos
                horaFin = horaFin * 60; // a minutos
                if (ahora >= horaInicio && ahora <= horaFin) {
                  enRango = true;
                }
              }
              if (enRango) {
                // cumple con la regla del día y hora
                // compli
                // Puedes agregar tu lógica de salida aquí
                min_gratis = reglaDia.min_gratis;
              } else {
                // no cumple el rango horario
                // no cumple
              }
            } else {
              // no existe regla hoy o "aplica" es false
              // no cumple
            }
          } catch (error) {
            console.error(error);
          }
        }
        //validar Reglas de precios y horarios
        //fin validar Reglas de precios y horarios
      } catch (error) {
        console.error(error);
      }
    }
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL =
      "SELECT id_transacion_ingreso,id_transacion FROM transacion_ingreso_parqueadero p WHERE p.es_activo=1 AND p.id_sucursal=:id_sucursal and placa=:placa;";
    let r = await conn.query2(SQL, { id_sucursal: id_sucursal, placa });
    if (r.length > 0) {
      //si encuentra no podemos dejar salir vh
      if (r[0].id_transacion === null) {
        //no tiene transacion pero validemos tiempo de gracias
        if (min_gratis > 0) {
          //validamos en la base de datos si hora de igreso es menor a 15 min
          let SQL = `SELECT fecha_ingreso FROM transacion_ingreso_parqueadero WHERE id_transacion_ingreso=:id_transacion_ingreso AND fecha_ingreso >= (CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '-05:00') - INTERVAL :min_gratis MINUTE);`;
          let r2 = await conn.query2(SQL, {
            id_transacion_ingreso: r[0].id_transacion_ingreso,
            min_gratis: min_gratis,
          });
          if (r2.length > 0) {
            //registramos la salida sin factura
            let SQL = `UPDATE transacion_ingreso_parqueadero SET fecha_salida=CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '-05:00'),es_activo=0 WHERE id_transacion_ingreso=:id_transacion_ingreso;`;
            await conn.query2(SQL, {
              id_transacion_ingreso: r[0].id_transacion_ingreso,
            });
            return { type: 1, retorno: "F-" + r[0].id_transacion_ingreso };
          }
        }
        if (placa_excepcion) {
          //registramos la salida sin factura
          let SQL = `UPDATE transacion_ingreso_parqueadero SET fecha_salida=CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '-05:00'),es_activo=0 WHERE id_transacion_ingreso=:id_transacion_ingreso;`;
          await conn.query2(SQL, {
            id_transacion_ingreso: r[0].id_transacion_ingreso,
          });
          return { type: 1, retorno: "F-" + r[0].id_transacion_ingreso };
        }
        return { type: 0, retorno: "F-" + r[0].id_transacion_ingreso };
      } else {
        return { type: 0, retorno: "I-" + r[0].id_transacion };
      }
    } else {
      //podemos dejar sasir el vh
      SQL = `SELECT id_transacion_ingreso,id_transacion,fecha_salida FROM transacion_ingreso_parqueadero p WHERE fecha_salida IS NOT NULL AND placa=:placa
            ORDER BY fecha_salida DESC LIMIT 1 ;`;
      r = await conn.query2(SQL, { id_sucursal: id_sucursal, placa });
      if (r.length > 0) {
        if (r[0].id_transacion === null) {
          return { type: 1, retorno: "F-" + r[0].id_transacion_ingreso };
        } else {
          return { type: 1, retorno: "I-" + r[0].id_transacion };
        }
      } else {
        //si encuentra no podemos dejar salir vh
        return { type: 0, retorno: "F-" };
      }
    }
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};
$.webhook_parking = async (
  id_company,
  token,
  id_sucursal,
  id_empleado,
  data,
) => {
  try {
    data.plate = data.plate.trim().toUpperCase();
    //paso 1 si es una entrada registrar la entrada "doorway": "entrance", salida "doorway": "leave",
    console.log(token);
    if (data.doorway === "entrance") {
      let r = await $.registrarIngresovehiculo(
        id_company,
        token,
        id_sucursal,
        id_empleado,
        data,
      );
      if (r.type == 1) {
        return {
          externalId: r.retorno,
          openBarrier: true,
        };
      } else {
        throw new Error(
          "Error al registrar ingreso de vehículo: " + JSON.stringify(r),
        );
      }
    } else {
      //salida de vh validar pago leave
      let r = await $.validarSarlidaVh(id_company, id_sucursal, data.plate);
      if (r.type == 1) {
        return {
          externalId: r.retorno,
          openBarrier: true,
        };
      } else {
        return {
          externalId: r.retorno,
          openBarrier: false,
        };
      }
    }
    // conn = await objGestorBd.getConnectionEmpresa(id_company);
    // let SQlCategoria = objGestorSQL.getSqlNombre("integrador_tienddi", "list_categorias");
    // await conn.query2(SQlCategoria, {});
    //paso 0  manejo de cola
    //paso 1 si es una entrada registrar la entrada "doorway": "entrance",
    //validar que no exista ya una entrda y que no se repita ver si el servicio ya valida esto
    //paso 2 si es una salida "doorway": "leave", validar si ya tiene salida
    //paso 3 ver si cuando entra carro en cuenti se vee
    return {
      externalId: "cuenti-51814955",
      openBarrier: true,
    };
  } catch (error) {
    console.error(error);
    throw error;
  }
};
$.get_data_company = async (id_empresa, id_sucursal) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL =
      "SELECT nombre_empresa,nit_empresa,id_empresa,es_multi_empresa,alias FROM empresas WHERE id_empresa=:id_empresa";
    let data_base = (await conn.query2(SQL, { id_empresa: id_empresa }))[0];
    if (data_base.es_multi_empresa == 1) {
      SQL =
        "SELECT nombre_empresa,nit_empresa,id_empresa,es_multi_empresa,id_empresa_padre,alias FROM empresas WHERE id_empresa_padre=:id_empresa AND id_sucursal=:id_sucursal;";
      let data_base_sucursal = await conn.query2(SQL, {
        id_empresa: id_empresa,
        id_sucursal: id_sucursal,
      });
      if (data_base_sucursal.length > 0) {
        if (
          data_base_sucursal[0].nombre_empresa != null &&
          data_base_sucursal[0].nit_empresa !== null
        ) {
          if (
            data_base_sucursal[0].nombre_empresa.toString().trim().length > 0 &&
            data_base_sucursal[0].nit_empresa.toString().trim().length > 0
          ) {
            data_base = data_base_sucursal[0];
          }
        }
      }
    }
    //capturara imagen
    SQL =
      "SELECT id_imagen,nombre,bits,tamano,formato,ext1,ext2,id_empresa,id_sucursal FROM imagenes WHERE id_sucursal=:id_sucursal AND id_empresa=:id_empresa;";
    let logo = "";
    let queryForList2 = await conn.query2(SQL, {
      id_empresa: id_empresa,
      id_sucursal: id_sucursal,
    });
    if (queryForList2.length === 0) {
      SQL =
        "SELECT COUNT(*) as total FROM empresas e INNER JOIN imagenes i ON(e.id_imagen=i.id_imagen) WHERE e.id_empresa=:id_empresa LIMIT 1;";
      let countResult = await conn.query2(SQL, { id_empresa: id_empresa });
      if (countResult[0].total > 0) {
        SQL =
          "SELECT i.id_imagen,formato FROM empresas e INNER JOIN imagenes i ON(e.id_imagen=i.id_imagen) WHERE e.id_empresa=:id_empresa LIMIT 1;";
        let queryForList = await conn.query2(SQL, { id_empresa: id_empresa });
        logo =
          queryForList[0].id_imagen +
          ";" +
          (queryForList[0].formato == null
            ? ""
            : queryForList[0].formato.toString());
      } else {
        logo = "";
      }
    } else {
      logo =
        id_empresa +
        "_" +
        id_sucursal +
        ";" +
        queryForList2[0].formato.toString();
    }
    if (logo != "") {
      data_base.logo = `https://s3-us-west-2.amazonaws.com/documentosj4/${id_empresa}/imagenes_empresa/${logo.split(";")[0]}.${logo.split(";")[1]}`;
    }
    return data_base;
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};

$.pre_activar_plan = async (id_empresa, id_transaccion) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    //Paso 1 valido que si en la tabla empresa_intento_pago_pre_activacion ya existe un registro hace 3 dias termino aqui
    let cont = await conn.query2(
      "SELECT COUNT(*) FROM empresa_intento_pago_pre_activacion WHERE id_empresa=1  AND fecha_registro >= DATE_SUB(CURDATE(), INTERVAL 10 DAY);",
      { id_empresa: id_empresa },
    );
    if (cont[0]["COUNT(*)"] > 0) {
      return {
        type: 1,
        message: "Ya existe un intento de activacion en los ultimos 10 dias",
      };
    } else {
      //Paso 2 registro en la tabla empresa_intento_pago_pre_activacion
      await conn.query2(
        "INSERT INTO empresa_intento_pago_pre_activacion(id_empresa,fecha_registro,id_transaccion)VALUES(:id_empresa,NOW(),:id_transaccion);",
        { id_empresa: id_empresa, id_transaccion: id_transaccion },
      );
      //Paso 3 registro  UPDATE plan_empresa SET fecha_vencimiento=:fecha_vencimiento WHERE id_empresa=:id_empresa and es_activo=1;
      let lstPlan = await conn.query2(
        "SELECT id_plan_empresa,fecha_vencimiento FROM plan_empresa WHERE es_activo=1 AND id_empresa=:id_empresa;",
        { id_empresa: id_empresa },
      );
      let fecha_vencimiento = new Date();
      fecha_vencimiento.setDate(fecha_vencimiento.getDate() + 1); //sumar 1 dias
      if (lstPlan.length > 0) {
        let id_plan_empresa_activo = lstPlan[0].id_plan_empresa;
        //si fecha_vencimiento es menor que hoy sumo 1 dia a hoy
        let fecha_vencimiento_plan = new Date(lstPlan[0].fecha_vencimiento);
        if (fecha_vencimiento_plan < fecha_vencimiento) {
          await conn.query2(
            "UPDATE plan_empresa SET fecha_vencimiento=:fecha_vencimiento WHERE id_plan_empresa=:id_plan_empresa_activo;",
            {
              fecha_vencimiento: fecha_vencimiento,
              id_plan_empresa_activo: id_plan_empresa_activo,
            },
          );
        }
      } else {
        //activo demo 1 dia
        await conn.query2(
          "UPDATE aplicaciones_empresa SET fecha_vencimiento=:fecha_vencimiento WHERE id_empresa=:id_empresa;",
          { fecha_vencimiento: fecha_vencimiento, id_empresa: id_empresa },
        );
      }
      return { type: 1, message: " Se entrego 1 dia" };
    }
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};

$.getId_usuario_id_empleado = async (id_company, id_empleado) => {
  let cache =
    "cache_validar_id_usuario_empleado_" + id_company + "_" + id_empleado;
  let tiepo_cache_segundos = 60 * 60 * 24 * 31; //por un mes
  let data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }
  let respuesta = null;
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = `SELECT id_usuario_portal FROM adm_empleados WHERE id_empleado=:id_empleado;`;
    let rows = await conn.query2(SQL, { id_empleado: id_empleado });
    if (rows.length > 0) {
      respuesta = { type: 1, id_usuario_portal: rows[0].id_usuario_portal };
      return respuesta;
    } else {
      respuesta = { type: 0, message: "No se encontro el empleado" };
      return respuesta;
    }
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
    await $.storeInCache(
      cache,
      respuesta,
      (ttlInSeconds = tiepo_cache_segundos),
    );
  }
};
$.getPermiso = async (id_empresa, id_usuario, id_permiso) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    //Paso 1 valido que si en la tabla empresa_intento_pago_pre_activacion ya existe un registro hace 3 dias termino aqui
    let cont = await conn.query2(
      "SELECT COUNT(*) FROM permisos_usuarios WHERE es_activo=1 AND id_usuario=:id_usuario AND id_empresa=:id_empresa AND id_lista_permisos=:id_lista_permisos;",
      {
        id_empresa: id_empresa,
        id_usuario: id_usuario,
        id_lista_permisos: id_permiso,
      },
    );
    if (cont[0]["COUNT(*)"] > 0) {
      return { type: 1, message: "El usuario ya tiene permisos" };
    } else {
      return { type: 0, message: "El usuario no tiene permisos" };
    }
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.validar_permiso = async (id_company, id_empleado, id_permiso) => {
  //valido cache
  let cache =
    "cache_validar_permiso_" +
    id_company +
    "_" +
    id_empleado +
    "_" +
    id_permiso;
  let tiepo_cache_segundos = 60 * 60 * 6; //6 horas
  let data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }
  let respuesta = await $.getId_usuario_id_empleado(id_company, id_empleado);
  if (respuesta.type == 1) {
    let permiso = await $.getPermiso(
      id_company,
      respuesta.id_usuario_portal,
      id_permiso,
    );
    if (permiso.type == 1) {
      await $.storeInCache(
        cache,
        { type: 1, message: "El usuario tiene permisos" },
        (ttlInSeconds = tiepo_cache_segundos),
      );
      return { type: 1, message: "El usuario tiene permisos" };
    } else {
      await $.storeInCache(
        cache,
        { type: 0, message: "El usuario no tiene permisos" },
        (ttlInSeconds = tiepo_cache_segundos),
      );
      return { type: 0, message: "El usuario no tiene permisos" };
    }
  } else {
    await $.storeInCache(
      cache,
      { type: 0, message: "No se encontro el empleado" },
      (ttlInSeconds = tiepo_cache_segundos),
    );
    return { type: 0, message: "No se encontro el empleado" };
  }
};
$.buscarTransacionTag = async (id_company, nombre) => {
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = `SELECT id,id_transacion FROM transacion_tag2 WHERE nombre =:nombre and es_activa=1;`;
    let rows = await conn.query2(SQL, { nombre: nombre });
    if (rows.length > 0) {
      let SQL = `SELECT c.ciudad,c.zona,tipoDocumento,n_transacion,nFactura,t.id_transacion,t.total_neto,t.es_activo,t.id_cliente,t.fecha_registro,
c.nombre_cliente,t.es_nula,tipo_documento_anterior,n_transacion_anterior
FROM transacion_encabezado t INNER JOIN adm_cliente c ON (c.id_cliente=t.id_cliente) WHERE t.id_transacion=:id_transacion;`;
      let rows2 = await conn.query2(SQL, {
        id_transacion: rows[0].id_transacion,
      });
      return rows2[0];
    } else {
      return { type: 0, message: "No se encontro tags" };
    }
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};
$.validarCrearColumna = async (
  id_empresa,
  nombre_tabla,
  nombre_columna,
  id_aplicacion,
) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    //Paso 1 valido que si en la tabla empresa_intento_pago_pre_activacion ya existe un registro hace 3 dias termino aqui
    let cont = await conn.query2(
      `SELECT COUNT(*) FROM ejecucion_validacion_columna_creada 
WHERE id_empresa=:id_empresa AND nombre_columna=:nombre_columna 
AND nombre_tabla=:nombre_tabla AND id_aplicacion=:id_aplicacion;`,
      {
        id_empresa: id_empresa,
        nombre_tabla: nombre_tabla,
        nombre_columna: nombre_columna,
        id_aplicacion: id_aplicacion,
      },
    );
    if (cont[0]["COUNT(*)"] > 0) {
      return { type: 1 };
    } else {
      return { type: 0 };
    }
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};

$.registrarCrearColumna = async (
  id_empresa,
  nombre_tabla,
  nombre_columna,
  id_aplicacion,
) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    //Paso 1 valido que si en la tabla empresa_intento_pago_pre_activacion ya existe un registro hace 3 dias termino aqui
    await conn.query2(
      `INSERT INTO ejecucion_validacion_columna_creada(id_empresa,nombre_columna,nombre_tabla,id_aplicacion,fecha_registro)
VALUE(:id_empresa,:nombre_columna,:nombre_tabla,:id_aplicacion,now());`,
      {
        id_empresa: id_empresa,
        nombre_tabla: nombre_tabla,
        nombre_columna: nombre_columna,
        id_aplicacion: id_aplicacion,
      },
    );
    return { type: 1 };
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.valiadarRangosDeFechasDeVentasCierreCaja = async (
  id_company,
  id_empleado,
  id_sucursal,
) => {
  let cache =
    "cache_validacion_rangos_fechas_cierre_caja_" +
    id_company +
    "_" +
    id_empleado +
    "_" +
    id_sucursal;
  let data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }
  let conn = null;
  try {
    let sw_crear_columna = false;
    conn = await objGestorBd.getConnectionEmpresa(id_company);

    let SQL = `SHOW COLUMNS FROM transacion_encabezado_ext LIKE 'es_conciliado';`;
    if (
      (
        await $.validarCrearColumna(
          id_company,
          "transacion_encabezado_ext",
          "es_conciliado",
          2,
        )
      ).type == 0
    ) {
      let rows_existe = await conn.query2(SQL);
      if (rows_existe.length == 0) {
        //crear columna es_conciliado
        await conn.query2(
          `ALTER TABLE transacion_encabezado_ext
      ADD COLUMN es_conciliado TINYINT (2) DEFAULT 0 NULL,
      ADD COLUMN id_conciliacio_pago INT NULL,
      ADD INDEX (es_conciliado),
      ADD FOREIGN KEY (id_conciliacio_pago) REFERENCES transacion_conciliacion_pagos (id_conciliacio_pago);`,
          {},
        );
        await conn.query2(
          `UPDATE  transacion_encabezado_ext SET es_conciliado=1;`,
          {},
        );
        await $.registrarCrearColumna(
          id_company,
          "transacion_encabezado_ext",
          "es_conciliado",
          2,
        );
        sw_crear_columna = true;
      } else {
        //de tabla quedo borrado pero si se creo
        await conn.query2(
          `UPDATE  transacion_encabezado_ext SET es_conciliado=1;`,
          {},
        );
        await $.registrarCrearColumna(
          id_company,
          "transacion_encabezado_ext",
          "es_conciliado",
          2,
        );
      }
    }
    //ya esta creado la columna
    SQL = `SELECT STRAIGHT_JOIN MIN(t.fecha_real) AS fecha_minima_venta, MAX(t.fecha_real)AS fecha_maxima_venta FROM transacion_encabezado t 
INNER JOIN transacion_encabezado_ext ext ON(t.id_transacion=ext.id_transacion)
WHERE ext.es_conciliado=0 AND t.id_empleado=:id_empleado AND t.es_nula=0 and t.id_sucursal=:id_sucursal and t.tipoDocumento in(1,9,2,6);`;

    SQL = `SELECT STRAIGHT_JOIN MIN(t.fecha_registro) AS fecha_minima_venta, now()AS fecha_maxima_venta FROM transacion_encabezado t 
INNER JOIN transacion_encabezado_ext ext ON(t.id_transacion=ext.id_transacion)
WHERE ext.es_conciliado=0 AND t.id_empleado=:id_empleado and t.id_sucursal=:id_sucursal  and t.tipoDocumento in(1,9,2,6);`;
    if (id_empleado == 0) {
      SQL = SQL.replace("AND t.id_empleado=:id_empleado", "");
    }
    let row = await conn.query2(SQL, {
      id_sucursal: id_sucursal,
      id_empleado: id_empleado,
    });
    await $.storeInCache(
      cache,
      { sw_crear_columna: sw_crear_columna, data: row },
      (ttlInSeconds = 60 * 1),
    ); //1 min
    return { sw_crear_columna: sw_crear_columna, data: row };
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.valiadar_pago_realizado_mesa_columna = async (id_company) => {
  let cache = "cache_valiadar_pago_realizado_mesa_columna_" + id_company;
  let data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }
  let conn = null;
  try {
    let sw_crear_columna = false;
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = `SHOW COLUMNS FROM transacion_mesas LIKE 'pago_realizado';`;
    if (
      (
        await $.validarCrearColumna(
          id_company,
          "transacion_mesas",
          "pago_realizado",
          2,
        )
      ).type == 0
    ) {
      let rows_existe = await conn.query2(SQL);
      if (rows_existe.length == 0) {
        //crear columna es_conciliado
        await conn.query2(
          `ALTER TABLE transacion_mesas
  ADD COLUMN pago_realizado TINYINT (2) DEFAULT 0 NULL;`,
          {},
        );
        await $.registrarCrearColumna(
          id_company,
          "transacion_mesas",
          "pago_realizado",
          2,
        );
        sw_crear_columna = true;
      } else {
        //de tabla quedo borrado pero si se creo
        await $.registrarCrearColumna(
          id_company,
          "transacion_mesas",
          "pago_realizado",
          2,
        );
      }
    }
    await $.storeInCache(
      cache,
      { sw_crear_columna: false },
      (ttlInSeconds = 60 * 60 * 24 * 30),
    ); //1 min
    return { sw_crear_columna: sw_crear_columna };
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.get_personalizacion_sucursal = async (id_company, id_sucursal) => {
  let cache =
    "cache_personalizado_modulos_sucursal_" + id_company + "_" + id_sucursal;
  let data_cache = await $.getFromCache(cache);
  let r = null;
  if (data_cache === null) {
    let conn = null;
    try {
      conn = await objGestorBd.getConnectionEmpresa(id_company);
      let SQL =
        "SELECT personalizado FROM adm_sucursal WHERE  id_sucursal=:id_sucursal;";
      r = await conn.query2(SQL, { id_sucursal: id_sucursal });
      return r[0].personalizado;
    } catch (error) {
      console.error(error);
      throw error;
    } finally {
      if (conn !== null) {
        console.log("cierre conexion " + conn.threadId);
        // conn.end();
        conn.release(); //release to pool
      }
      await $.storeInCache(cache, r[0].personalizado, (ttlInSeconds = 60 * 60)); //cache por 1 hora
    }
  } else {
    return data_cache;
  }
};

$.activar_impuesto_consumo_lujo = async (
  id_company,
  id_sucursal,
  es_activo,
) => {
  let cache =
    "cache_personalizado_modulos_sucursal_" + id_company + "_" + id_sucursal;
  let r = null;
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL =
      "UPDATE adm_sucursal SET personalizado=:personalizado WHERE id_sucursal=:id_sucursal;";
    if (es_activo == 0) {
      r = await conn.query2(SQL, {
        id_sucursal: id_sucursal,
        personalizado: null,
      });
    } else {
      let p = {
        impuestos_personalizados: {
          impuesto_consumo: {
            impuesto_1: {
              tipo: "valor",
              nombre: "Impoconsumo licores y cigarrillos",
              nombre_corto: "Impo",
              nombre_corto2: "I-Impo",
              descripcion: "Impoconsumo licores y cigarrillos",
              nombre_campo: "total_impoconsumo",
              nombre_combinado: "Impoconsumo + Estampilla",
              abreviatura: "I",
              valor_basico: 0,
              nombre_combinado2: "Impoconsumo + ICUI",
            },
            impuesto_2: {
              tipo: "valor",
              nombre: "Estampillas",
              nombre_corto: "Est",
              nombre_corto2: "E-Est",
              descripcion: "Estampillas",
              nombre_campo: "total_estampilla",
              nombre_combinado: "Impoconsumo + Estampilla",
              abreviatura: "E",
              valor_basico: 0,
              nombre_combinado2: "Estampilla + IBUA",
            },
          },
          impuesto_personalizado: {
            impuesto_1: {
              tipo: "porcentaje",
              nombre: "Impuesto Nacional al Consumo",
              nombre_corto: "INC",
              nombre_corto2: "INC",
              descripcion: "IC",
              nombre_campo: "Impuesto Nacional al Consumo",
              nombre_combinado: "INC",
              abreviatura: "INC",
              valor_basico: 8,
              nombre_combinado2: "Impuesto Nacional al Consumo",
            },
            impuesto_2: {
              tipo: "valor",
              nombre: "IBUA",
              nombre_corto: "IBUA",
              nombre_corto2: "B-IBUA",
              descripcion: "IBUA ULTRAPROCESADOS BEBIDAS",
              nombre_campo: "total_estampilla",
              nombre_combinado: "ICUI + IBUA",
              abreviatura: "B",
              valor_basico: 0,
              nombre_combinado2: "Estampilla + IBUA",
            },
          },
        },
      };
      r = await conn.query2(SQL, {
        id_sucursal: id_sucursal,
        personalizado: p,
      });
    }
    SQL =
      "SELECT personalizado FROM adm_sucursal WHERE  id_sucursal=:id_sucursal;";
    r = await conn.query2(SQL, { id_sucursal: id_sucursal });
    return r[0].personalizado;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
    await $.storeInCache(cache, r[0].personalizado, (ttlInSeconds = 60 * 60)); //cache por 1 hora
  }
};

$.get_consecutivos = async (id_company) => {
  let cache = "cache_consecutivo_es_activo" + id_company;
  let data_cache = await $.getFromCache(cache);
  let r = null;
  if (data_cache === null) {
    let conn = null;
    try {
      conn = await objGestorBd.getConnectionEmpresa(id_company);
      let SQL =
        "SELECT id_consecutivo,es_activo,id_sucursal FROM adm_consecutivos WHERE es_activo=1;";
      r = await conn.query2(SQL, {});
      return r;
    } catch (error) {
      console.error(error);
      throw error;
    } finally {
      if (conn !== null) {
        console.log("cierre conexion " + conn.threadId);
        // conn.end();
        conn.release(); //release to pool
      }
      await $.storeInCache(cache, r, (ttlInSeconds = 60 * 60)); //cache por 1 hora
    }
  } else {
    return data_cache;
  }
};

$.get_empresa_contingencia = async (id_empresa) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL = `SELECT id_empresa,nombre_empresa,nit_empresa,id_sucursal FROM empresas 
WHERE id_empresa=:id_empresa OR id_empresa_padre=:id_empresa AND es_activo=1 GROUP BY nit_empresa;`;
    const rows = await conn.query2(SQL, {
      id_empresa: id_empresa,
    });
    return rows;
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.get_consecutivosSistemaContingencia = async (id_company) => {
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL =
      "SELECT id_consecutivo,es_activo,id_sucursal,nombre_consecutivo,resolucion FROM adm_consecutivos WHERE es_activo=1 and es_contingencia=1 and tipo_consecutivo=1;";
    r = await conn.query2(SQL, {});
    return r;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.consultarEstadoContingencia = async (id_empresa, nit, id_consecutivo) => {
  try {
    let token = await $.getTokenEfimero(id_empresa);
    let config = {
      method: "get",
      timeout: 1000 * 4, // Wait for 5 seconds
      url: `https://contingencia-dian-api.cuenti.co/api/contingencia/estado/${id_empresa}/${nit}/${id_consecutivo}`,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Auth-Token-Empresa": id_empresa,
        Authorization: "Bearer " + token,
      },
    };
    const resp = await axios(config);
    return resp.data;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
  }
};

$.validarBolsasFE = async (id_empresa) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL = `SELECT b.id,b.id_empresa,b.cantidad_documentos,b.ultima_compra FROM fe_saldo_bolsa b  WHERE b.id_empresa=:id_empresa;`;
    const rows = await conn.query2(SQL, {
      id_empresa: id_empresa,
    });
    if (rows.length > 0) {
      return rows[0].cantidad_documentos;
    } else {
      return 0;
    }
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};

$.actualizarCostosCasoPuntoCaliente = async (
  id_company,
  id_centro_costo,
  id_sucursal,
) => {
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL =
      "UPDATE transacion_encabezado SET id_centro_costo=:id_centro_costo WHERE id_sucursal=:id_sucursal AND tipoDocumento=1";
    let r = await conn.query2(SQL, {
      id_centro_costo: id_centro_costo,
      id_sucursal: id_sucursal,
    });

    SQL = `UPDATE transacion_detalle d
JOIN transacion_encabezado e 
  ON e.id_transacion = d.id_transacion
SET d.id_centro_costo = :id_centro_costo
WHERE e.id_sucursal = :id_sucursal
  AND e.tipoDocumento = 1
  AND d.tipoDocumento = 1;`;
    let r2 = await conn.query2(SQL, {
      id_centro_costo: id_centro_costo,
      id_sucursal: id_sucursal,
    });
    return {
      afecatodTransaciones: r.affectedRows,
      afectadoDetalle: r2.affectedRows,
    };
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};
$.actualizarCostosCasoCompras = async (
  id_company,
  id_centro_costo,
  id_sucursal,
) => {
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL =
      "UPDATE transacion_encabezado SET id_centro_costo=:id_centro_costo WHERE id_sucursal=:id_sucursal AND tipoDocumento=1";
    let r = await conn.query2(SQL, {
      id_centro_costo: id_centro_costo,
      id_sucursal: id_sucursal,
    });

    SQL = `UPDATE transacion_detalle d
JOIN transacion_encabezado e 
  ON e.id_transacion = d.id_transacion
SET d.id_centro_costo = :id_centro_costo
WHERE e.id_sucursal = :id_sucursal
  AND e.tipoDocumento = 7
  AND d.tipoDocumento = 7;`;
    let r2 = await conn.query2(SQL, {
      id_centro_costo: id_centro_costo,
      id_sucursal: id_sucursal,
    });
    return {
      afecatodTransaciones: r.affectedRows,
      afectadoDetalle: r2.affectedRows,
    };
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};
$.lista_empresas = async () => {
  let cache = "cache_lista_empresas_basico";
  let data_cache = await $.getFromCache(cache);
  if (data_cache === null) {
    let conn = null;
    try {
      console.log("traer conexion");
      conn = await objGestorBd.getPool_bases();
      let SQL =
        "SELECT id_empresa,nombre_empresa FROM empresas WHERE es_activo=1;";
      const rows = await conn.query2(SQL, {});
      await $.storeInCache(cache, rows, (ttlInSeconds = 60 * 60)); //cache por 1 hora
      return rows;
    } catch (err) {
      console.log("error:" + err);
      throw err;
    } finally {
      if (conn !== null) {
        console.log("cierre conexion " + conn.threadId);
        conn.end(); //cerrar conexion y regresarlo
      }
    }
  } else {
    return data_cache;
  }
};
$.lista_empresas_id = async (id_empresa) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL =
      "SELECT id_empresa,nombre_empresa FROM empresas WHERE es_activo=1 and id_empresa=:id_empresa;";
    const rows = await conn.query2(SQL, { id_empresa: id_empresa });
    return rows;
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};

$.get_ordenes_compra_interna_cantidad = async (
  id_company,
  id_sucursal,
  id_producto,
) => {
  let cache =
    "cache_ordenes_compra_interna_cantidad_" +
    id_company +
    "_" +
    id_sucursal +
    "_" +
    id_producto;
  let data_cache = await $.getFromCache(cache);
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = `SELECT 
    SUM(dd.cantidad) - SUM(dd.cantidad_original_pedido) AS cantidad
FROM vent_detalle_documento dd
STRAIGHT_JOIN vent_documento d 
    ON d.id_documento = dd.id_documento
WHERE dd.id_producto = :id_producto
    AND dd.tasa_cumplimiento < 100
    AND d.tipoDocumento = 24
    AND d.es_nula = 0
    AND d.es_activo = 1 AND d.id_sucursal=:id_sucursal;
    `;
    r = await conn.query2(SQL, {
      id_sucursal: id_sucursal,
      id_producto: id_producto,
    });
    return r;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};
$.get_ordenes_compra_a_cantidad = async (
  id_company,
  id_sucursal,
  id_producto,
) => {
  let cache =
    "cache_ordenes_compra_cantidad_" +
    id_company +
    "_" +
    id_sucursal +
    "_" +
    id_producto;
  let data_cache = await $.getFromCache(cache);
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = `SELECT 
    SUM(dd.cantidad) - SUM(dd.cantidad_original_pedido) AS cantidad
FROM vent_detalle_documento dd
STRAIGHT_JOIN vent_documento d 
    ON d.id_documento = dd.id_documento
WHERE dd.id_producto = :id_producto
    AND dd.tasa_cumplimiento < 100
    AND d.tipoDocumento = 23
    AND d.es_nula = 0
    AND d.es_activo = 1 AND d.id_sucursal=:id_sucursal;
    `;
    r = await conn.query2(SQL, {
      id_sucursal: id_sucursal,
      id_producto: id_producto,
    });
    return r;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};
$.consultar_empresa_sucursal = async (id_empresa, id_sucursal) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let id_empresa_hija = id_empresa;

    let SQL =
      "SELECT id_sector_empresa,id_empresa,id_empresa_padre,id_sucursal,es_activo,nit_empresa,es_multi_empresa FROM empresas WHERE  (id_empresa=:id_empresa) and es_activo=1";
    let rows = await conn.query2(SQL, { id_empresa: id_empresa });
    if (rows[0].es_multi_empresa == 1) {
      SQL =
        "SELECT id_sector_empresa,id_empresa,id_empresa_padre,id_sucursal,es_activo,nit_empresa,es_multi_empresa FROM empresas WHERE (id_empresa=:id_empresa OR id_empresa_padre=:id_empresa) and es_activo=1";
      rows = await conn.query2(SQL, { id_empresa: id_empresa });
      if (rows.length > 0) {
        //busco  id_empresa_hija
        for (let row of rows) {
          if (row.id_sucursal === id_sucursal) {
            id_empresa_hija = row.id_empresa;
            break;
          }
        }
      }
    }
    SQL =
      "SELECT id_sector_empresa,nit_empresa,nombre_empresa,ciudad,departamento,pais  FROM empresas WHERE id_empresa=:id_empresa;";
    rows = await conn.query2(SQL, { id_empresa: id_empresa });
    return {
      id_empresa_hija: id_empresa_hija,
      id_empresa: id_empresa,
      id_sucursal: id_sucursal,
      nit_empresa: rows[0].nit_empresa,
      nombre_empresa: rows[0].nombre_empresa,
      ciudad: rows[0].ciudad,
      departamento: rows[0].departamento,
      pais: rows[0].pais,
      id_sector_empresa: rows[0].id_sector_empresa,
    };
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};
$.consultar_empresa_sucursal_moneda = async (id_empresa, id_sucursal) => {
  let cache =
    "cache_consultar_empresa_sucursal_moneda_" + id_empresa + "_" + id_sucursal;
  let data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }

  let conn = null;
  try {
    let consultar_empresa_sucursal = await $.consultar_empresa_sucursal(
      id_empresa,
      id_sucursal,
    );
    conn = await objGestorBd.getConnectionEmpresa(
      consultar_empresa_sucursal.id_empresa_hija,
    );
    let SQL = `SELECT id_sucursal,nombre_sucursal,digitos_decimales,reondeoTotales,simbolo_moneda FROM adm_sucursal WHERE id_sucursal=:id_sucursal;`;
    let rows = await conn.query2(SQL, { id_sucursal: id_sucursal });
    let r = {
      ...consultar_empresa_sucursal,
      id_sucursal: id_sucursal,
      nombre_sucursal: null,
      digitos_decimales: null,
      reondeoTotales: null,
      simbolo_moneda: null,
    };
    if (rows.length > 0) {
      r.nombre_sucursal = rows[0].nombre_sucursal;
      r.digitos_decimales = rows[0].digitos_decimales;
      r.reondeoTotales = rows[0].reondeoTotales;
      r.simbolo_moneda = rows[0].simbolo_moneda;
    }

    await $.storeInCache(cache, r, (ttlInSeconds = 60 * 30)); //cache por 1 hora
    return r;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.consultarConsecutivosAndEmpleado = async (
  id_company,
  id_empleado,
  id_sucursal,
) => {
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = `SELECT c.id_sucursal,c.id_consecutivo,c.nombre_consecutivo,c.prefijo,c.es_factura_electronica,c.fecha_vencimiento,c.finaliza,c.numero+1 AS numero
FROM adm_consecutivo_empleado ce INNER JOIN adm_consecutivos c ON(c.id_consecutivo=ce.id_consecutivo) 
WHERE c.es_activo=1 AND ce.es_activo=1 AND ce.id_empleado=:id_empleado AND (c.id_sucursal=:id_sucursal OR c.id_sucursal IS NULL)  ORDER BY c.id_sucursal DESC;
    `;
    let r = await conn.query2(SQL, {
      id_sucursal: id_sucursal,
      id_empleado: id_empleado,
    });
    SQL =
      "SELECT id_usuario_portal FROM adm_empleados WHERE id_empleado=:id_empleado;";
    let r1 = await conn.query2(SQL, { id_empleado: id_empleado });

    let r_permiso = await $.getPermiso(
      id_company,
      r1[0].id_usuario_portal,
      140,
    );
    return {
      consecutivo: r,
      id_usuario: r1[0].id_usuario_portal,
      r_permiso: r_permiso,
    };
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};
$.listaProvedoresIsa = async (id_company) => {
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = `SELECT id_cliente,nombre_cliente,identificacion FROM adm_cliente WHERE es_activo=1 AND es_proveedor=1 AND id_cliente >2;`;
    let r = await conn.query2(SQL, {});
    return r;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.get_cuenti_pay_boton_confirmar_pago = async (id) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    let SQL = "SELECT * FROM cuenti_pay_boton_confirmar_pago WHERE id=:id;";
    const rows = await conn.query2(SQL, { id: id });
    return rows;
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end(); //cerrar conexion y regresarlo
    }
  }
};

$.listaSucursalesCache = async (id_company) => {
  let cache = "cache_lista_sucursales_" + id_company;
  let data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }
  let conn = null;
  let r = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = `SELECT id_sucursal,nombre_sucursal,nota,modificicar_precio_minimos_otras_sucursales,modificicar_descuento_maximo_otras_sucursales,actualizarPrecioVentaSucursales,
activar_venta_compra_licores,actualizarPrecioCostoSucursales,vender_ip_estampilla,id_padre FROM adm_sucursal;`;
    r = await conn.query2(SQL, {});
    return r;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
    if (r !== null) {
      await $.storeInCache(cache, r, (ttlInSeconds = 60 * 60)); //cache por 1 hora
    }
  }
};

$.insert_cola_empresa = async (id_empresa, evento) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    const SQL = `
        INSERT IGNORE INTO log_transacciones.cola_empresa (id_empresa, evento)
        VALUES (:id_empresa, :evento);
      `;
    const result = await conn.query2(SQL, {
      id_empresa: id_empresa,
      evento: evento,
    });
    if (result.affectedRows === 0) {
      return { type: 1 }; // ya existía
    }
    return { type: 1 }; // insertó
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end();
    }
  }
};

$.get_conf_modulos_sucursal_obtenerVariable = async (
  id_company,
  id_sucursal,
  variable,
  defecto,
) => {
  let valor = defecto;
  let conf_modulos = await $.get_conf_modulos_sucursal(id_company, id_sucursal);
  if (conf_modulos !== null && conf_modulos !== undefined) {
    try {
      conf_modulos = JSON.parse(conf_modulos);
      if (
        conf_modulos[variable] !== undefined &&
        conf_modulos[variable] !== null
      ) {
        valor = conf_modulos[variable];
      }
    } catch (error) {
      console.error(error);
    }
  }
  return { type: 1, valor: valor };
};

$.insert_empresa_conector_aplicacion = async (id_empresa, aplicacion) => {
  let conn = null;
  try {
    console.log("traer conexion");
    conn = await objGestorBd.getPool_bases();
    const SQL = `
        INSERT IGNORE INTO j4pro_base.empresa_conector_aplicacion (id_empresa, fecha_registro, aplicacion)
VALUES (:id_empresa, NOW(), :aplicacion);
      `;
    const result = await conn.query2(SQL, {
      id_empresa: id_empresa,
      aplicacion: aplicacion,
    });
    if (result.affectedRows === 0) {
      return { type: 1 }; // ya existía
    }
    return { type: 1 }; // insertó
  } catch (err) {
    console.log("error:" + err);
    throw err;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.end();
    }
  }
};

$.actualizarPedidoVictor = async (id_company, id_transacion, id_documento) => {
  let conn = null;
  let r = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    let SQL = `UPDATE vent_documento SET esFacturado=1,es_activo=0,id_transacion=:id_transacion WHERE id_documento=:id_documento;`;
    r = await conn.query2(SQL, {
      id_transacion: id_transacion,
      id_documento: id_documento,
    });
    return r;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.get_category = async (id_company) => {
  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);

    let SQlCategoria = objGestorSQL.getSqlNombre(
      "integrador_tienddi",
      "list_categorias",
    );
    return await conn.query2(SQlCategoria, {});
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.get_existencias = async (id_company, id_sucursal, id_productos) => {
  const productos = Array.isArray(id_productos) ? id_productos : [id_productos];
  if (
    productos.length === 0 ||
    productos.length > 10 ||
    productos.some(
      (id_producto) =>
        id_producto === undefined ||
        id_producto === null ||
        (typeof id_producto === "string" && id_producto.trim() === ""),
    )
  ) {
    throw new RangeError("Debe enviar entre 1 y 10 id_producto");
  }

  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);

    const parametros = { id_sucursal: id_sucursal };
    const placeholders = productos.map((id_producto, index) => {
      const parametro = `id_producto_${index}`;
      parametros[parametro] = id_producto;
      return `:${parametro}`;
    });
    const SQL = `
      SELECT \`id_producto\`, \`existencias\`
      FROM \`inv_producto_sucursal\`
      WHERE \`id_sucursal\`=:id_sucursal
        AND \`id_producto\` IN (${placeholders.join(", ")});
    `;
    return await conn.query2(SQL, parametros);
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      // conn.end();
      conn.release(); //release to pool
    }
  }
};

$.get_conciliacion_pagos = async (
  id_company,
  es_activo,
  id_sucursal,
  fecha1,
  fecha2,
) => {
  const inicio = moment.utc(fecha1, moment.ISO_8601, true);
  const fin = moment.utc(fecha2, moment.ISO_8601, true);
  const maximoRangoMs = 30 * 24 * 60 * 60 * 1000;
  if (
    !inicio.isValid() ||
    !fin.isValid() ||
    fin.isBefore(inicio) ||
    fin.diff(inicio) > maximoRangoMs
  ) {
    throw new RangeError(
      "El rango de fechas debe ser válido y no puede superar 30 días.",
    );
  }

  const cacheParams = JSON.stringify({
    id_company,
    es_activo,
    id_sucursal,
    fecha1,
    fecha2,
  });
  const cache =
    "cache_get_conciliacion_pagos_" +
    crypto.createHash("sha256").update(cacheParams).digest("hex");
  const data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }

  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    const SQL = `
      SELECT
        cex.total_diferencia_inventarios AS totalDiferenciaInventarios,
        cex.descuadre_inventarios AS descuadreInventarios,
        cex.modelo_nuevo,
        cex.uuid,
        c.id_conciliacio_pago,
        c.id_empleado,
        c.json,
        c.id_empleado_master,
        c.id_banco,
        c.nota,
        c.fecha_registro,
        c.es_activo,
        em.nombre_completo AS empleado_master,
        e.nombre_completo AS empleado,
        b.nombre AS banco,
        cex.efectivo_sistema,
        cex.efectivo_caja,
        cex.es_descuadre_efectivo
      FROM transacion_conciliacion_pagos c
      LEFT JOIN adm_banco b ON (c.id_banco = b.id_banco)
      LEFT JOIN adm_empleados e ON (e.id_empleado = c.id_empleado)
      INNER JOIN adm_empleados em ON (em.id_empleado = c.id_empleado_master)
      LEFT JOIN transacion_conciliacion_pagos_ex cex
        ON (c.id_conciliacio_pago = cex.id_conciliacio_pago)
      WHERE c.es_activo = :es_activo
        AND c.id_sucursal = :id_sucursal
        AND c.fecha_registro BETWEEN :fecha1 AND :fecha2;
    `;
    const rows = await conn.query2(SQL, {
      es_activo,
      id_sucursal,
      fecha1,
      fecha2,
    });
    await $.storeInCache(cache, rows, 10 * 60);
    return rows;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.release();
    }
  }
};

$.get_cartera_por_tercero = async (id_company, id_cliente, tipo) => {
  const tipoCartera = typeof tipo === "string" ? tipo.trim().toLowerCase() : "";
  if (tipoCartera !== "ventas" && tipoCartera !== "compras") {
    throw new RangeError("El tipo debe ser 'ventas' o 'compras'.");
  }

  const filtroTipoDocumento = tipoCartera === "ventas" ? "IN (1, 9)" : "= 7";
  const cacheParams = JSON.stringify({
    id_company,
    id_cliente,
    tipo: tipoCartera,
  });
  const cache =
    "cache_get_cartera_por_tercero_" +
    crypto.createHash("sha256").update(cacheParams).digest("hex");
  const data_cache = await $.getFromCache(cache);
  if (data_cache !== null) {
    return data_cache;
  }

  let conn = null;
  try {
    conn = await objGestorBd.getConnectionEmpresa(id_company);
    const SQL = `
      SELECT
        e.id_transacion,
        e.tipoDocumento,
        CONCAT(IFNULL(e.prefijo, ''), e.nFactura) AS documento_numero,
        e.n_transacion,
        e.fecha_registro,
        e.fecha_vencimiento,
        ROUND(e.total_neto, 2) AS total_neto,
        ROUND(e.total_deuda, 2) AS total_deuda,
        ROUND(e.total_abono, 2) AS total_abono,
        ROUND(e.total_deuda - e.total_abono, 2) AS saldo_pendiente,
        DATEDIFF(
          DATE(CONVERT_TZ(NOW(), '+00:00', '-05:00')),
          e.fecha_vencimiento
        ) AS dias_mora,
        c.id_cliente,
        c.nombre_cliente,
        c.identificacion,
        c.telefono2 AS movil,
        c.email1 AS email,
        IF(
          qr.codeUnicoQr IS NULL,
          NULL,
          CONCAT('https://app.cuenti.co/j4.htm?i=', qr.codeUnicoQr)
        ) AS enlace_publico
      FROM transacion_encabezado e
      JOIN adm_cliente c ON c.id_cliente = e.id_cliente
      LEFT JOIN transacion_codigos_qr qr ON qr.id_transacion = e.id_transacion
      WHERE e.id_cliente = :id_cliente
        AND e.id_cliente > 2
        AND c.cliente_predeterminado=0
        AND e.tipoDocumento ${filtroTipoDocumento}
        AND e.es_nula = 0
        AND e.es_activo = 1
        AND e.fecha_registro >= DATE_SUB(
          DATE(CONVERT_TZ(NOW(), '+00:00', '-05:00')),
          INTERVAL 1 YEAR
        )
        AND ROUND(e.total_deuda - e.total_abono, 2) > 0
      ORDER BY e.fecha_vencimiento, e.id_transacion
      LIMIT 200;
    `;
    const rows = await conn.query2(SQL, { id_cliente });
    await $.storeInCache(cache, rows, 5 * 60);
    return rows;
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    if (conn !== null) {
      console.log("cierre conexion " + conn.threadId);
      conn.release();
    }
  }
};
// Exportamos
module.exports = $;
