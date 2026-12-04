import { detalharValorCorrida } from '../util/ridePrice.js';
import { addLog } from '../util/logs.js';

export const price = async (req,res) => {
    const {distancia,passengerId} = req.body;

    const { valor, valorIntegral, adicionalNoturno, valorAdicionalNoturno } = detalharValorCorrida(distancia);

    const price = {
        valor: valor,
        valorIntegral: valorIntegral,
        distancia: distancia,
        adicionalNoturno: adicionalNoturno,
        valorAdicionalNoturno: valorAdicionalNoturno,
        descontoPrimeiraCorrida: false,      // desconto desativado, como hoje
        valorDescontoPrimeiraCorrida: 0
    };

    addLog(passengerId,'Consultou preço de uma corrida',distancia.toFixed(2) + 'km $'+valor.toFixed(2));
    return res.status(200).json(price);
} 