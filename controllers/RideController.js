import Ride from '../models/ride.js';
import Driver from '../models/driver.js';
import Passenger from '../models/passenger.js';
import { WebSocket } from 'ws';
import { addLog, addDriverLog } from '../util/logs.js';
import { calcularValorCorrida } from '../util/ridePrice.js';
import mongoose from 'mongoose';


/*
export const store = async (req,res) => {
    
    const {passengerId,origem,destino,duracao,distancia,valor: valorApp,pagamentoId} = req.body;
   
     if (typeof distancia !== 'number' || !(distancia > 0)) {
        return res.status(400).json({error: 'Distância inválida.'});
    }

    // o valor é sempre recalculado no servidor; o enviado pelo app é ignorado
    const valor = calcularValorCorrida(distancia);

    if (valorApp !== valor) {
        console.log(`Valor divergente: app R$ ${valorApp}, servidor R$ ${valor}`);
        addLog(passengerId,'Valor da corrida divergente',`App: R$ ${valorApp} Servidor: R$ ${valor}`);
    }

    const newRide = new Ride({passenger:passengerId,origem,destino,duracao,distancia,valor,pagamento:pagamentoId});


  
    newRide.events.push({data: new Date(),descricao: "Aguardando Motorista"});
    await newRide.save();

    const passenger = await Passenger.findById(passengerId).select('name'); 

    const drivers = await Driver.find({online:true, ativo:true}).select('pushToken name');
    const toDrivers = [];
    const toDriversName = [];
    drivers.forEach((driver)=>{
        if(driver.pushToken){
            toDrivers.push(driver.pushToken);
            toDriversName.push(driver.name);
        }
    });
    
    const stringDriversName = toDriversName.join(", ");
    console.log('Notificando os motoristas =>',stringDriversName);
    
    // envia a notificação para o motorista
    const sound = 'default';
    const title = 'Nova Corrida Solicitada';
    //const body = 'Abra o aplicativo Braz Taxi para motoristas para ver os detalhes da corrida.';
    const body = `${passenger.name} solicita uma corrida de ${origem.address}, para ${destino.address}, no valor de R$ ${valor.toFixed(2)}.`;
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
        },
       
        body: JSON.stringify({to:toDrivers,sound,title,body, priority: "high"})
    });

    if(response.status!==200){
        console.log(response.errors);
    }

    addLog(passengerId,'Solicitou uma corrida',`De: ${origem.address} Para: ${destino.address} Valor: R$ ${valor.toFixed(2)}`);
    addLog(passengerId,'Motoristas notificados',stringDriversName);
    
    const retRide = await Ride.findById(newRide._id).populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages');
    
    return res.status(201).json(retRide);

}
*/

// ---- texto da notificação de nova corrida ----
// R$ 18,50
const valorNotificacao = (v) => `R$ ${Number(v ?? 0).toFixed(2).replace('.', ',')}`;

// Encurta o endereço do Google para caber na notificação:
// "Rua Coronel Pinto, 120 - Centro, Brazópolis - MG, 37530-000, Brasil" -> "Rua Coronel Pinto, 120"
const enderecoCurto = (endereco, max = 45) => {
    let e = String(endereco ?? '').trim();
    if (!e) return 'endereço não informado';
    const traco = e.indexOf(' - ');
    if (traco > 0) {
        e = e.slice(0, traco);
    } else {
        // sem " - ": fica com as duas primeiras partes ("Praça da Matriz, s/n")
        e = e.split(',').slice(0, 2).join(',').trim();
    }
    return e.length > max ? e.slice(0, max - 1).trimEnd() + '…' : e;
};

// Primeiro nome do passageiro para o título da notificação: "maria aparecida souza" -> "Maria"
const primeiroNome = (nome, max = 20) => {
    const p = String(nome ?? '').trim().split(/\s+/)[0] ?? '';
    if (!p) return '';
    const n = p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1).toLocaleLowerCase('pt-BR');
    return n.length > max ? n.slice(0, max - 1) + '…' : n;
};

export const store = async (req,res) => {
    
    const {passengerId,origem,destino,duracao,distancia,valor: valorApp,pagamentoId} = req.body;

    if (typeof distancia !== 'number' || !(distancia > 0)) {
        return res.status(400).json({error: 'Distância inválida.'});
    }

    // NOVO: só passageiro com e-mail verificado pode pedir corrida (o app já exige; agora a API também)
    const passenger = await Passenger.findById(passengerId).select('name emailVerifiedAt');
    if (!passenger || !passenger.emailVerifiedAt) {
        return res.status(403).json({error: 'E-mail não verificado.'});
    }

    // NOVO: só uma corrida em andamento por passageiro (status 0 a 4), considerando as últimas 3 horas
    const tresHorasAtras = new Date(Date.now() - 3 * 60 * 60 * 1000);
    const corridaEmAndamento = await Ride.exists({
        passenger: passengerId,
        status: { $gte: 0, $lte: 4 },
        data: { $gte: tresHorasAtras },
    });
    if (corridaEmAndamento) {
        return res.status(409).json({error: 'Você já tem uma corrida em andamento.'});
    }

    // o valor é sempre recalculado no servidor; o enviado pelo app é ignorado
    const valor = calcularValorCorrida(distancia);

    if (valorApp !== valor) {
        console.log(`Valor divergente: app R$ ${valorApp}, servidor R$ ${valor}`);
        addLog(passengerId,'Valor da corrida divergente',`App: R$ ${valorApp} Servidor: R$ ${valor}`);
    }

    const newRide = new Ride({passenger:passengerId,origem,destino,duracao,distancia,valor,pagamento:pagamentoId});

    newRide.events.push({data: new Date(),descricao: "Aguardando Motorista"});
    await newRide.save();

    const drivers = await Driver.find({online:true, ativo:true}).select('pushToken name');
    const toDrivers = [];
    const toDriversName = [];
    drivers.forEach((driver)=>{
        if(driver.pushToken){
            toDrivers.push(driver.pushToken);
            toDriversName.push(driver.name);
        }
    });
    
    const stringDriversName = toDriversName.join(", ");
    console.log('Notificando os motoristas =>',stringDriversName);
    
    // envia a notificação para os motoristas
    // 14/12/2026: texto curto, com o essencial primeiro (a notificação fechada mostra só 1 ou 2 linhas).
    // Antes: título "Nova Corrida Solicitada" e corpo "<passageiro> solicita uma corrida de <origem>,
    // para <destino>, no valor de R$ 18.50." com os endereços completos do Google.
    // Agora:  título "🚕 Chamando táxi · R$ 18,50" e corpo "Rua Coronel Pinto, 120 → Hospital Santa Casa · Pix".
    let nomePagamento = '';
    try {
        await newRide.populate('pagamento', 'nome');
        nomePagamento = newRide.pagamento?.nome ?? '';
    } catch (e) {
        console.log('Notificação: não foi possível buscar a forma de pagamento =>', e?.message);
    }
    const sound = 'default';
    // 17/12/2026: primeiro nome do passageiro no título ("🚕 Maria chama táxi · R$ 18,50").
    // Sem nome cadastrado, fica como antes ("🚕 Chamando táxi · R$ 18,50").
    const nomePassageiro = primeiroNome(passenger?.name);
    const title = nomePassageiro
        ? `🚕 ${nomePassageiro} chama táxi · ${valorNotificacao(valor)}`
        : `🚕 Chamando táxi · ${valorNotificacao(valor)}`;
    const body = `${enderecoCurto(origem?.address)} → ${enderecoCurto(destino?.address)}${nomePagamento ? ` · ${nomePagamento}` : ''}`;
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({to:toDrivers,sound,title,body, priority: "high"})
    });

    if(response.status!==200){
        console.log(response.errors);
    }

    addLog(passengerId,'Solicitou uma corrida',`De: ${origem.address} Para: ${destino.address} Valor: R$ ${valor.toFixed(2)}`);
    addLog(passengerId,'Motoristas notificados',stringDriversName);
    
    const retRide = await Ride.findById(newRide._id).populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages');
    
    return res.status(201).json(retRide);

}

// chamada pelo driver ao aceitar a corrida
export const accept = async (req, res) => {
    const rideId = req.params.id;
    const { driverId } = req.body;

    // Atualização atômica com condição, evita que dois motoristas aceitem a mesma corrida ao mesmo tempo
    const updatedRide = await Ride.findOneAndUpdate(
        { 
            _id: rideId, 
            status: 0   // Só aceita se ainda estiver disponível
        },
        {
            $set: {
                status: 1,
                driver: driverId,
                veiculo: null, // vamos buscar depois
            },
            $push: {
                events: { data: new Date(), descricao: "Corrida aceita" }
            }
        },
        { 
            new: true,           // Retorna o documento atualizado
            runValidators: true 
        }
    );

    if (!updatedRide) {
        return res.status(400).json({ 
            error: 'Corrida não disponível no momento.' 
        });
    }

    // Agora buscamos o driver e populamos tudo
    const driver = await Driver.findById(driverId).select('veiculo name avatar rating telefone');
    
    if (driver) {
        updatedRide.veiculo = driver.veiculo;
        await updatedRide.save(); // só para atualizar o veículo
    }

    // Populate completo
    const acceptedRide = await Ride.findById(rideId)
        .populate('passenger', 'name avatar rating telefone')
        .populate('driver', 'name avatar rating telefone')
        .populate('pagamento', 'nome')
        .select('status data distancia duracao valor origem destino events messages veiculo');

    // WebSocket
   
      
    const wss = req.app.get("wss");
    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN && client.id === acceptedRide.passenger._id.toString()) {
            client.send(JSON.stringify({ origin: 'ride', ride: acceptedRide }));
        }
    });
    
    addDriverLog(driverId, 'Aceitou uma corrida', 
        `De: ${acceptedRide.origem.address} Para: ${acceptedRide.destino.address} Valor: R$ ${acceptedRide.valor.toFixed(2)}`);

    return res.status(200).json(acceptedRide);
};

/*
export const acceptAntigo = async (req,res) => {

    const rideId = req.params.id;
    const {driverId} = req.body;
    
    const ride = await Ride.findById(rideId);
    


    if(ride.status!==0) {
       return res.status(400).json({error: 'Corrida não disponível no momento.'});
    }
    const driver = await Driver.findById(driverId);
    ride.status = 1;
    ride.driver = driverId;
    ride.veiculo = driver.veiculo;
    ride.events.push({data: new Date(),descricao: "Corrida aceita"});
    await ride.save();

     const acceptedRide = await Ride.findById(rideId).populate('passenger','name avatar rating telefone').populate('driver','name avatar rating telefone').populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages veiculo');



     const wss = req.app.get("wss");
      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            if(client.id==ride.passenger._id){
                client.send(JSON.stringify({origin:'ride',ride:acceptedRide}));
            }
        }
      });
    addDriverLog(driverId,'Aceitou uma corrida',`De: ${ride.origem.address} Para: ${ride.destino.address} Valor: R$ ${ride.valor.toFixed(2)}`);
    return res.status(200).json(acceptedRide);

  

}
*/

// ==================== CICLO DA CORRIDA (motorista) ====================
// Só o motorista da corrida avança, e só um passo por vez:
// 1 aceita -> 2 a caminho -> 3 chegou -> 4 em viagem -> 5 finalizada

const POP_PASSAGEIRO = 'name avatar rating telefone';
const CAMPOS_CORRIDA = 'status data distancia duracao valor origem destino events messages veiculo';

const avancarCorrida = async (req, res, { de, para, descricao, extras = {}, camposMotorista = 'name avatar rating telefone' }) => {
    const rideId = req.params.id;
    const { driverId } = req.body;

    if (!mongoose.isValidObjectId(rideId)) {
        res.status(404).json({ error: 'Corrida não encontrada.' });
        return null;
    }

    // atualização atômica: só passa se a corrida é deste motorista e está no status anterior
    const atualizada = await Ride.findOneAndUpdate(
        { _id: rideId, driver: driverId, status: de },
        {
            $set: { status: para, ...extras },
            $push: { events: { data: new Date(), descricao } },
        },
        { new: true }
    );

    if (!atualizada) {
        // mesmo passo repetido (ex.: o app reenviou depois de uma falha de rede): devolve a corrida sem alterar nada
        const jaAvancou = await Ride.exists({ _id: rideId, driver: driverId, status: para });
        if (!jaAvancou) {
            res.status(400).json({ error: 'Ação não permitida para esta corrida.' });
            return null;
        }
    }

    const ride = await Ride.findById(rideId)
        .populate('passenger', POP_PASSAGEIRO)
        .populate('driver', camposMotorista)
        .populate('pagamento', 'nome')
        .select(CAMPOS_CORRIDA);

    // avisa o passageiro só quando houve mudança de verdade
    if (atualizada) {
        const wss = req.app.get('wss');
        wss.clients.forEach((client) => {
            if (client.readyState === WebSocket.OPEN && client.id === ride.passenger._id.toString()) {
                client.send(JSON.stringify({ origin: 'ride', ride }));
            }
        });
    }

    return { ride, atualizada };
};

export const onWay = async (req,res) => {
    const resultado = await avancarCorrida(req, res, { de: 1, para: 2, descricao: 'Motorista a Caminho' });
    if (!resultado) return;
    return res.status(200).json(resultado.ride);
}

export const arrived = async (req,res) => {
    const resultado = await avancarCorrida(req, res, { de: 2, para: 3, descricao: 'Motorista chegou' });
    if (!resultado) return;
    return res.status(200).json(resultado.ride);
}

export const start = async (req,res) => {
    const {latitude,longitude} = req.body;
    const resultado = await avancarCorrida(req, res, {
        de: 3, para: 4, descricao: 'Corrida iniciada',
        extras: { embarque: { data: new Date(), latitude, longitude } },
    });
    if (!resultado) return;
    return res.status(200).json(resultado.ride);
}


/*

export const onWay = async (req,res) => {

    const rideId = req.params.id;

    const ride = await Ride.findById(rideId);
    ride.status = 2;
    ride.events.push({data: new Date(),descricao: "Motorista a Caminho"});
    await ride.save();

    const onWayRide = await Ride.findById(rideId).populate('passenger','name avatar rating telefone').populate('driver','name avatar rating telefone').populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages veiculo');

    const wss = req.app.get("wss");
     wss.clients.forEach((client) => {
       if (client.readyState === WebSocket.OPEN) {
           if(client.id==ride.passenger._id){
               client.send(JSON.stringify({origin:'ride',ride:onWayRide}));
           }
       }
     });

   return res.status(200).json(onWayRide);

}

export const arrived = async (req,res) => {

    const rideId = req.params.id;

    const ride = await Ride.findById(rideId);
    ride.status = 3;
    ride.events.push({data: new Date(),descricao: "Motorista chegou"});
    await ride.save();

    const newRide = await Ride.findById(rideId).populate('passenger','name avatar rating telefone').populate('driver','name avatar rating telefone').populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages veiculo');

    const wss = req.app.get("wss");
     wss.clients.forEach((client) => {
       if (client.readyState === WebSocket.OPEN) {
           if(client.id==ride.passenger._id){
               client.send(JSON.stringify({origin:'ride',ride:newRide}));
           }
       }
     });

   return res.status(200).json(newRide);

}

export const start = async (req,res) => {

    const rideId = req.params.id;
    const {latitude,longitude} = req.body;
   
    
    const ride = await Ride.findById(rideId);
    ride.status = 4;
    ride.embarque = {data: new Date(),latitude:latitude,longitude:longitude};
    ride.events.push({data: new Date(),descricao: "Corrida iniciada"});
    await ride.save();

    const newRide = await Ride.findById(rideId).populate('passenger','name avatar rating telefone').populate('driver','name avatar rating telefone').populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages veiculo');

    const wss = req.app.get("wss");
     wss.clients.forEach((client) => {
       if (client.readyState === WebSocket.OPEN) {
           if(client.id==ride.passenger._id){
               client.send(JSON.stringify({origin:'ride',ride:newRide}));
           }
       }
     });

   return res.status(200).json(newRide);

}
*/
/*
export const restoreDriverRide = async (req,res) => {
    const rideId = req.params.id;

    const ride = await Ride.findById(rideId).populate('passenger','name avatar rating telefone').populate('driver','name avatar rating telefone').populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages veiculo');

    if(!ride){
        return res.status(404).json({error:'Corrida não encontrada.'});
    }
    if(ride.status<0){
        return res.status(404).json({error:'Corrida não encontrada.'});
    }
    return res.status(200).json(ride);

}

export const restorePassengerRide = async (req,res) => {

    const rideId = req.params.id;
   // console.log('restore passenger rideId =>',rideId);
    const ride = await Ride.findById(rideId).populate('passenger','name avatar rating telefone').populate('driver','name avatar rating telefone').populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages veiculo');
    

    if(!ride){
        return res.status(404).json({error:'Corrida não encontrada.'});
    }
    if(ride.status<0){
        return res.status(404).json({error:'Corrida não encontrada.'});
    }
    return res.status(200).json(ride);

}
*/
/*
export const finish = async (req,res) => {

    const rideId = req.params.id;
    const {latitude,longitude} = req.body;
   
    
    const ride = await Ride.findById(rideId);
    ride.status = 5;
    ride.desembarque = {data: new Date(),latitude:latitude,longitude:longitude};
    ride.events.push({data: new Date(),descricao: "Corrida concluida"});
    ride.valorPlataforma = 0; //ride.valor * process.env.PERCENTUAL_PLATAFORMA / 100;
    ride.valorDriver = ride.valor - ride.valorPlataforma;
    await ride.save();

    const newRide = await Ride.findById(rideId).populate('passenger','name avatar rating telefone').populate('driver','name avatar rating telefone pix').populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages veiculo');

    const wss = req.app.get("wss");
     wss.clients.forEach((client) => {
       if (client.readyState === WebSocket.OPEN) {
           if(client.id==ride.passenger._id){
               client.send(JSON.stringify({origin:'ride',ride:newRide}));
           }
       }
     });
   addDriverLog(ride.driver._id,'Finalizou uma corrida',`De: ${ride.origem.address} Para: ${ride.destino.address} Valor: R$ ${ride.valor.toFixed(2)}`);
   return res.status(200).json(newRide);

}
*/

export const finish = async (req,res) => {
    const {latitude,longitude,driverId} = req.body;
    const resultado = await avancarCorrida(req, res, {
        de: 4, para: 5, descricao: 'Corrida concluida',
        extras: { desembarque: { data: new Date(), latitude, longitude }, valorPlataforma: 0 },
        camposMotorista: 'name avatar rating telefone pix',
    });
    if (!resultado) return;

    const { ride, atualizada } = resultado;
    if (atualizada) {
        // plataforma sem taxa: o motorista recebe o valor inteiro da corrida
        await Ride.updateOne({ _id: atualizada._id }, { $set: { valorDriver: atualizada.valor } });
        addDriverLog(driverId,'Finalizou uma corrida',`De: ${ride.origem.address} Para: ${ride.destino.address} Valor: R$ ${ride.valor.toFixed(2)}`);
    }
    return res.status(200).json(ride);
}
export const passengerCancel = async (req,res) => {

    const {passengerId} = req.body;
    const rideId = req.params.id;

    const ride = await Ride.findById(rideId);
    
    if(ride.status!==0){
        addLog(passengerId,'Tentou cancelar uma corrida',`Status da Corrida: ${ride.status}`);
        return res.status(400).json({error:'Esta corrida não pode ser cancelada.'});
    }

    if(ride.passenger != passengerId){
        return res.status(403).json({error:'Você não tem permissão para cancelar esta corrida.'});
    }


    ride.status = -1;
    ride.events.push({data: new Date(),descricao: "Corrida cancelada pelo passageiro"});
    await ride.save();
    addLog(passengerId,'Cancelou uma corrida',`De: ${ride.origem.address} Para: ${ride.destino.address} Valor: R$ ${ride.valor.toFixed(2)}`);
    return res.status(200).json(ride);
}

export const driverCancel = async (req,res) => {

    const {driverId,motivo} = req.body;
    const rideId = req.params.id;

    const ride = await Ride.findById(rideId);
    
   
    if(ride.driver._id != driverId){
        return res.status(403).json({error:'Você não tem permissão para cancelar esta corrida.'});
    }


    ride.status = -2;
    ride.events.push({data: new Date(),descricao: "Corrida cancelada pelo motorista"});
    ride.motivoCancelamento = motivo;
    await ride.save();

    const newRide = await Ride.findById(rideId).populate('passenger','name avatar rating telefone').populate('driver','name avatar rating telefone pix').select('status data distancia duracao valor origem destino pagamento events messages veiculo');

    const wss = req.app.get("wss");
     wss.clients.forEach((client) => {
       if (client.readyState === WebSocket.OPEN) {
           if(client.id==ride.passenger._id){
               client.send(JSON.stringify({origin:'ride',ride:newRide}));
           }
       }
     });
   addDriverLog(driverId,'Cancelou uma corrida',`De: ${ride.origem.address} Para: ${ride.destino.address} Valor: R$ ${ride.valor.toFixed(2)} Motivo: ${motivo}`);
   return res.status(200).json(newRide);
}

/*
export const status = async (req,res) => {
    const rideId = req.params.id;

    const ride = await Ride.findById(rideId,'status');

    if (!ride){
        return res.status(404).json({error:'Corrida não encontrada'});
    }

    return res.status(200).json({status:ride.status});
}
*/

export const index =  async (req,res) => {

    const rides = await Ride.find({status:0}).populate('passenger','name avatar rating').populate('pagamento','nome').select('data distancia duracao valor origem destino');

    return res.status(200).json(rides);

}

/*
export const ratePassenger = async (req,res) => {

    const rideId = req.params.id;
    const {rating} = req.body;

    const ride = await Ride.findById(rideId);
    ride.passengerRating = rating;
    await ride.save();
    const passenger = await Passenger.findById(ride.passenger);
    passenger.votes = passenger.votes + 1;
    passenger.totalRating = passenger.totalRating + rating;
    let newRating = (passenger.totalRating + rating) / (passenger.votes + 1);
    passenger.rating = parseFloat(newRating.toFixed(1));
    await passenger.save();
    return res.status(200).json(ride);

}
*/
export const ratePassenger = async (req,res) => {
    const rideId = req.params.id;
    const {rating, driverId} = req.body;

    if (typeof rating !== 'number' || rating < 1 || rating > 5) {
        return res.status(400).json({error: 'Avaliação inválida.'});
    }

    const ride = await Ride.findOneAndUpdate(
        { _id: rideId, driver: driverId, status: 5, passengerRating: null },
        { $set: { passengerRating: rating } },
        { new: true }
    );

    if (!ride) {
        return res.status(400).json({error: 'Esta corrida não pode ser avaliada.'});
    }

    const passenger = await Passenger.findByIdAndUpdate(
        ride.passenger,
        { $inc: { votes: 1, totalRating: rating } },
        { new: true }
    );
    passenger.rating = parseFloat((passenger.totalRating / passenger.votes).toFixed(1));
    await passenger.save();

    return res.status(200).json(ride);
}

/*
export const rateDriver = async (req,res) => {

    const rideId = req.params.id;
    const {rating} = req.body;
    const ride = await Ride.findById(rideId);
    ride.driverRating = rating;
    await ride.save();
    const driver = await Driver.findById(ride.driver);
    driver.votes = driver.votes + 1;
    driver.totalRating = driver.totalRating + rating;
    let newRating = (driver.totalRating + rating) / (driver.votes + 1);
    driver.rating = parseFloat(newRating.toFixed(1));
    await driver.save();
    return res.status(200).json(ride);

}
*/
export const rateDriver = async (req,res) => {
    const rideId = req.params.id;
    const {rating, passengerId} = req.body;

    // 2. só aceita nota de 1 a 5
    if (typeof rating !== 'number' || rating < 1 || rating > 5) {
        return res.status(400).json({error: 'Avaliação inválida.'});
    }

    // 1 e 3. grava a nota só se a corrida for deste passageiro, estiver
    // concluída e ainda não tiver sido avaliada (atômico: evita voto duplo)
    const ride = await Ride.findOneAndUpdate(
        { _id: rideId, passenger: passengerId, status: 5, driverRating: null },
        { $set: { driverRating: rating } },
        { new: true }
    );

    if (!ride) {
        return res.status(400).json({error: 'Esta corrida não pode ser avaliada.'});
    }

    // 4. soma voto e nota uma única vez e recalcula a média
    const driver = await Driver.findByIdAndUpdate(
        ride.driver,
        { $inc: { votes: 1, totalRating: rating } },
        { new: true }
    );
    driver.rating = parseFloat((driver.totalRating / driver.votes).toFixed(1));
    await driver.save();

    return res.status(200).json(ride);
}

export const detailPassenger =  async (req,res) => {

    const rideId = req.params.id;
    const {passengerId} = req.body;

    try {
        const ride = await Ride.findById(rideId).populate('driver','name avatar rating').populate('pagamento','nome').select('data passenger status origem destino distancia duracao valor veiculo driverRating events');
        if(ride.passenger != passengerId)  throw 'Não autorizado';
        if(!ride) throw 'Corrida não encontrada';
        addLog(passengerId,'Acessou dados de uma corrida',rideId);
        return res.status(200).json(ride);
    } catch (error) {
        console.log(error);
        return res.status(404).json({erro:'Corrida não encontrada'});
    }

    
}

export const detailDriver =  async (req,res) => {

    const rideId = req.params.id;
    const {driverId} = req.body;

    try {
        const ride = await Ride.findById(rideId).populate('passenger','name avatar rating').populate('pagamento','nome').select('data driver status origem destino distancia duracao valor veiculo passengerRating events');
        if(ride.driver != driverId)  throw 'Não autorizado';
        if(!ride) throw 'Corrida não encontrada';
        return res.status(200).json(ride);
    } catch (error) {
        console.log(error);
        return res.status(404).json({erro:'Corrida não encontrada'});
    }

    
}

export const saveDriverMessage = async (req,res) => {
    const rideId = req.params.id;
    const {message,driverId} = req.body;

     const ride = await Ride.findById(rideId);
   
     if(!ride){
         return res.status(404).json({erro:'Corrida não encontrada'});
     }

     if(ride.status < 1 || ride.status > 3){
         return res.status(400).json({erro:'Corrida não pode receber mensagens.'});
     }
          
     if(ride.driver._id.toString() !== driverId){
         return res.status(403).json({erro:'Acesso negado.'});
     }

     if(!message || message.trim().length==0){
          return res.status(422).json({erro:'Mensagem inválida'});
     }

    ride.messages.push({sentAt: new Date(),sender:"Driver",message: message});
    await ride.save();
    const messages = ride.messages;

    // envia a mensagem via ws para o passenger
     const wss = req.app.get("wss");
     wss.clients.forEach((client) => {
       if (client.readyState === WebSocket.OPEN) {
           if(client.id==ride.passenger._id){
               client.send(JSON.stringify({origin:'chat',messages}));
           }
       }
     });
    // fim do envio de mensagem

    return res.status(201).json(messages);

}

export const savePassengerMessage = async (req,res) => {
    const rideId = req.params.id;
    const {message,passengerId} = req.body

    const ride = await Ride.findById(rideId).populate('passenger','name').populate('driver','pushToken');

     if(!ride){
         return res.status(404).json({erro:'Corrida não encontrada'});
     }

     if(ride.status < 1 || ride.status > 3){
         return res.status(400).json({erro:'Corrida não pode receber mensagens.'});
     }

      if(ride.passenger._id.toString() !== passengerId){
         return res.status(403).json({erro:'Acesso negado.'});
     }

     if(!message || message.trim().length==0){
          return res.status(422).json({erro:'Mensagem inválida'});
     }
    ride.messages.push({sentAt: new Date(),sender:"Passenger",message: message});
    await ride.save();
    const messages = ride.messages;

    // envia a notificação de nova mensagem para o motorista da corrida
    const toDrivers = [];
    toDrivers.push(ride.driver.pushToken);
    const sound = 'default';
    const title = `Mensagem de ${ride.passenger.name}`;
    const body = message;
    const type = 'chat';
    const data = {type:'chat',messages};
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({to:toDrivers,sound,title,body,data})
    });
    // fim do envio da notificação



    
    return res.status(201).json(messages);
}

export const getRideMessagesDriver = async (req,res) => {
     const rideId = req.params.id;
     const {driverId} = req.body

     const ride = await Ride.findById(rideId);

    
    if(!ride){
         return res.status(404).json({erro:'Corrida não encontrada'});
     }

     if(ride.driver._id.toString() !== driverId){
         return res.status(403).json({erro:'Acesso negado.'});
     }

     const messages = ride.messages;
     return res.status(200).json(messages);
}

export const getRideMessagesPassenger = async (req,res) => {
     const rideId = req.params.id;
     const {passengerId} = req.body
     
     const ride = await Ride.findById(rideId);

    if(!ride){
         return res.status(404).json({erro:'Corrida não encontrada'});
     }

     if(ride.passenger._id.toString() !== passengerId){
         return res.status(403).json({erro:'Acesso negado.'});
     }

     const messages = ride.messages;
     return res.status(200).json(messages);
}

// ==================== RESTORE E STATUS ====================
// Só devolve a corrida para quem participa dela. Para quem não participa,
// a resposta é a mesma de corrida inexistente (404), sem revelar que ela existe.

export const restoreDriverRide = async (req,res) => {
    const rideId = req.params.id;
    const { driverId } = req.body;

    if (!mongoose.isValidObjectId(rideId)) {
        return res.status(404).json({error:'Corrida não encontrada.'});
    }

    // corrida cancelada (status < 0) continua contando como não encontrada, como antes
    const ride = await Ride.findOne({ _id: rideId, driver: driverId, status: { $gte: 0 } })
        .populate('passenger', POP_PASSAGEIRO)
        .populate('driver','name avatar rating telefone')
        .populate('pagamento','nome')
        .select(CAMPOS_CORRIDA);

    if(!ride){
        return res.status(404).json({error:'Corrida não encontrada.'});
    }
    return res.status(200).json(ride);
}

export const restorePassengerRide = async (req,res) => {
    const rideId = req.params.id;
    const { passengerId } = req.body;

    if (!mongoose.isValidObjectId(rideId)) {
        return res.status(404).json({error:'Corrida não encontrada.'});
    }

    const ride = await Ride.findOne({ _id: rideId, passenger: passengerId, status: { $gte: 0 } })
        .populate('passenger', POP_PASSAGEIRO)
        .populate('driver','name avatar rating telefone pix')   // pix: a tela de corrida concluída precisa da chave
        .populate('pagamento','nome')
        .select(CAMPOS_CORRIDA);

    if(!ride){
        return res.status(404).json({error:'Corrida não encontrada.'});
    }
    return res.status(200).json(ride);
}

export const status = async (req,res) => {
    const rideId = req.params.id;
    const { passengerId } = req.body;

    if (!mongoose.isValidObjectId(rideId)) {
        return res.status(404).json({error:'Corrida não encontrada'});
    }

    // aqui o status negativo (cancelada) é devolvido normalmente: é a informação que o app precisa
    const ride = await Ride.findOne({ _id: rideId, passenger: passengerId }, 'status');

    if (!ride){
        return res.status(404).json({error:'Corrida não encontrada'});
    }

    return res.status(200).json({status:ride.status});
}



