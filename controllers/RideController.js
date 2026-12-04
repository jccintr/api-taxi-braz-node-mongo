import Ride from '../models/ride.js';
import Driver from '../models/driver.js';
import Passenger from '../models/passenger.js';
//import Bairro from '../models/bairro.js';
import { WebSocket } from 'ws';
import { addLog, addDriverLog } from '../util/logs.js';
import { calcularValorCorrida } from '../util/ridePrice.js';


// chamada pelo pax para solicitar a corrida
// criar storeWithDriver para corridas solicitadas para determinado motorista
/*
export const storeWithDriver = async (req,res) => {

    const {passengerId,origem,destino,duracao,distancia,valor,pagamentoId} = req.body;
    const driverId = req.params.driverId;
    const newRide = new Ride({passenger:passengerId,origem,destino,duracao,distancia,valor,pagamento:pagamentoId,driver:driverId});

    // Confirma no backend se tem direito ao desconto (nunca confie só no frontend)
    const totalRidesFinished = await Ride.countDocuments({
        passenger: passengerId,
        status: 5
    });
    if(totalRidesFinished === 0) {
         newRide.events.push({data: new Date(),descricao: "20% de desconto aplicado - Primeira corrida do passageiro"});
    }

    newRide.events.push({data: new Date(),descricao: "Aguardando Motorista"});
    await newRide.save();

    const passenger = await Passenger.findById(passengerId).select('name'); 


    const selectedDriver = await Driver.findById(driverId).select('name pushToken');
    const toDrivers = [];
    toDrivers.push(selectedDriver.pushToken)

     // envia a notificação para o motorista
    const sound = 'default';
    const title = `${passenger.name} solicita corrida`;
    const body = `${passenger.name} selecionou você para uma corrida de ${origem.address}, para ${destino.address}, no valor de R$ ${valor.toFixed(2)}.`;
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({to:toDrivers,sound,title,body})
    });

    if(response.status!==200){
        console.log(response.errors);
    }

    addLog(passengerId,`Solicitou uma corrida com o motorista ${selectedDriver.name}`,`De: ${origem.address} Para: ${destino.address} Valor: R$ ${valor.toFixed(2)}`);
    
    const retRide = await Ride.findById(newRide._id).populate('pagamento','nome').select('status data distancia duracao valor origem destino events messages');
    
    return res.status(201).json(retRide);

    

}
*/
export const store = async (req,res) => {
    
    const {passengerId,origem,destino,duracao,distancia,valor: valorApp,pagamentoId} = req.body;
   // const newRide = new Ride({passenger:passengerId,origem,destino,duracao,distancia,valor,pagamento:pagamentoId});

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


    // Confirma no backend se tem direito ao desconto (nunca confie só no frontend)
    /*
    const totalRidesFinished = await Ride.countDocuments({
        passenger: passengerId,
        status: 5
    });
    if(totalRidesFinished === 0) {
         newRide.events.push({data: new Date(),descricao: "20% de desconto aplicado - Primeira corrida do passageiro"});
    }
    */
    newRide.events.push({data: new Date(),descricao: "Aguardando Motorista"});
    await newRide.save();

    const passenger = await Passenger.findById(passengerId).select('name'); 


    const drivers = await Driver.find({online:true}).select('pushToken name');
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

// chamada pelo driver ao aceitar a corrida
export const accept = async (req, res) => {
    const rideId = req.params.id;
    const { driverId } = req.body;

    // Atualização atômica com condição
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
    /*
    const wss = req.app.get("wss");
      wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            if(client.id==ride.passenger._id){
                client.send(JSON.stringify({origin:'ride',ride:acceptedRide}));
            }
        }
      });
      */
      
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

export const finish = async (req,res) => {

    const rideId = req.params.id;
    const {latitude,longitude} = req.body;
   
    
    const ride = await Ride.findById(rideId);
    ride.status = 5;
    ride.desembarque = {data: new Date(),latitude:latitude,longitude:longitude};
    ride.events.push({data: new Date(),descricao: "Corrida concluida"});
    ride.valorPlataforma = ride.valor * process.env.PERCENTUAL_PLATAFORMA / 100;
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

export const status = async (req,res) => {
    const rideId = req.params.id;

    const ride = await Ride.findById(rideId,'status');

    if (!ride){
        return res.status(404).json({error:'Corrida não encontrada'});
    }

    return res.status(200).json({status:ride.status});
}

/*
export const price_backup_14_05_2026 = async (req,res) => {
    // parametros
    // * valorMinimoCorrida R$ 10
    // * valorKm R$ 2 / km
    //
    const tarifas = [15,20,25,30,35,40,45,50,60,70,75,80,90,100,110];
    const {distancia,passengerId} = req.body; 
    const BANDEIRADA = 17;
    const CUSTO_KM = 3.33;
    let ridePrice = 0;

    if(distancia<=1.6){
       ridePrice = process.env.VALOR_MINIMO_CORRIDA;
    } else {
       ridePrice =  ( distancia * CUSTO_KM ) + BANDEIRADA;
    }
  

    if(ridePrice < process.env.VALOR_MINIMO_CORRIDA) {
        ridePrice = process.env.VALOR_MINIMO_CORRIDA;
    } else {
        const maisProximo = tarifas.reduce((prev, curr) => {
            return (Math.abs(curr - ridePrice) < Math.abs(prev - ridePrice)) ? curr : prev;
        });
        ridePrice = maisProximo;
    }

    // se for entre 22h e 5h59min, acrescimo de 20%
    const time = new Date().toLocaleTimeString("pt-BR",{timeZone: "America/Sao_Paulo"});
    const hora = parseInt(time.split(':')[0]);

    if(hora > 21 || hora < 6) {
        ridePrice = ridePrice * 1.2;
    }
    console.log('ridePrice =>',ridePrice);
    ridePrice = Math.round(ridePrice,2);
    
    const price = {valor:parseFloat(ridePrice)};
    addLog(passengerId,'Consultou preço de uma corrida',distancia.toFixed(2) + 'km $'+parseFloat(ridePrice).toFixed(2));
    return res.status(200).json(price);

}

*/

// price original do braz driver
/*
export const priceOriginal = async (req,res) => {

    // parametros a serem considerados: preco do combustivel, distancia, horario
    // apos x horas, acrescimo de z %

    const {distancia,passengerId} = req.body;  // distancia em km por exemplo: 1.54km ou 0.95km
    const cf = parseFloat(process.env.PRECO_COMBUSTIVEL) / parseFloat(process.env.AUTONOMIA_POR_LITRO);
    let ridePrice = 0;
    ridePrice =  ( distancia * parseFloat(process.env.CUSTO_POR_KM) ) + parseFloat(process.env.TAXA_FIXA) + ( distancia * cf );
    if(ridePrice < parseFloat(process.env.VALOR_MINIMO_CORRIDA)) {
         ridePrice = process.env.VALOR_MINIMO_CORRIDA;
    }

    const time = new Date().toLocaleTimeString("pt-BR",{timeZone: "America/Sao_Paulo"});
    const hora = parseInt(time.split(':')[0]);
  
   // console.log('hora =>',hora);

    
    if(hora >= parseInt(process.env.HORARIO_LIMITE)){
        ridePrice = ridePrice * parseFloat(process.env.MULTIPLICADOR_HORARIO);
    } else if (hora < 7){
        ridePrice = ridePrice * parseFloat(process.env.MULTIPLICADOR_MADRUGADA);
    }

   
   
   if (distancia>=15){
       ridePrice = ridePrice * parseFloat(process.env.MULTIPLICADOR_KM);
    }

   const price = {valor:parseFloat(ridePrice)};
    //console.log(ridePrice);
    addLog(passengerId,'Consultou preço de uma corrida',distancia.toFixed(2) + 'km $'+parseFloat(ridePrice).toFixed(2));
    return res.status(200).json(price);
}
*/
export const index =  async (req,res) => {

    const rides = await Ride.find({status:0}).populate('passenger','name avatar rating').populate('pagamento','nome').select('data distancia duracao valor origem destino');

    return res.status(200).json(rides);

}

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

/*
export const priceTaxistas = async (req,res) => {

    
    const {distancia,localidadeId,passengerId} = req.body; 
    let ridePrice = 0;

    // Busca o bairro que contém a localidade com esse _id
    const bairro = await Bairro.findOne(
        { "localidades._id": localidadeId },
        { nome: 1, "localidades.$": 1 }   // projeta apenas o bairro e a localidade encontrada
    );

    if (!bairro || !bairro.localidades.length) {
        return res.status(404).json({
            success: false,
            message: 'Localidade não encontrada'
        });
    }
    console.log('localidade =>',bairro.localidades[0]);
    const localidade = bairro.localidades[0];
    ridePrice = bairro.localidades[0].valor;
   
    // se for entre 22h e 5h59min, acrescimo de 20% (bandeira 2)
    const time = new Date().toLocaleTimeString("pt-BR",{timeZone: "America/Sao_Paulo"});
    const hora = parseInt(time.split(':')[0]);
    let adicionalNoturno = false;
    let valorAdicionalNoturno = 0;
    if(hora > 21 || hora < 6) {
        //ridePrice = ridePrice * 1.2;
        adicionalNoturno = true;
        valorAdicionalNoturno = ridePrice * 0.2;
    }
    console.log('ridePrice =>',ridePrice);
    ridePrice = Math.round(ridePrice,2);
    // verifica se é a primeira corrida do passageiro, se for, aplica 20% de desconto
    const totalRidesFinished = await Ride.countDocuments({
        passenger: passengerId,
        status: 5
    });
    let valorDescontoPrimeiraCorrida = 0;
    if(totalRidesFinished == 0) {
        //ridePrice = ridePrice * 0.8;
        valorDescontoPrimeiraCorrida = ridePrice * 0.2;
    }
    const valorTotalCorrida = ridePrice + valorAdicionalNoturno - valorDescontoPrimeiraCorrida;
    const valorIntegralCorrida = ridePrice + valorAdicionalNoturno;
    ridePrice = Math.round(valorTotalCorrida,2);
    const price = {
        valor:parseFloat(ridePrice),
        valorIntegral: parseFloat(valorIntegralCorrida),
        distancia:distancia,
        bairro:bairro.nome,
        localidade:localidade,
        adicionalNoturno: adicionalNoturno,
        valorAdicionalNoturno: valorAdicionalNoturno,
        descontoPrimeiraCorrida: totalRidesFinished == 0 ? true : false,
        valorDescontoPrimeiraCorrida: valorDescontoPrimeiraCorrida
    };
    addLog(passengerId,'Consultou preço de uma corrida para '+ bairro.nome + ', ' + bairro.localidades[0].nome ,distancia.toFixed(2) + 'km $'+parseFloat(ridePrice).toFixed(2));
    return res.status(200).json(price);

}
*/
/*
export const price = async (req,res) => {
    const {distancia,passengerId} = req.body; 
   

     let ridePrice = 0

    if(distancia<=15){
       ridePrice = calcularPrecoAte15Km(distancia);
    } else {
      ridePrice = calcularPrecoAcima15Km(distancia);
    }



    

    // se for entre 22h e 5h59min, acrescimo de 20%
    const time = new Date().toLocaleTimeString("pt-BR",{timeZone: "America/Sao_Paulo"});
    const hora = parseInt(time.split(':')[0]);

    if(hora > 21 || hora < 6) {
        ridePrice = ridePrice * 1.2;
    }



//    console.log('ridePrice =>',ridePrice);
    ridePrice = Math.round(ridePrice,2);
    
    const price = {valor:parseFloat(ridePrice)};
    addLog(passengerId,'Consultou preço de uma corrida',distancia.toFixed(2) + 'km $'+parseFloat(ridePrice).toFixed(2));
    return res.status(200).json(price);

}
*/
/*
function calcularPrecoAte15Km(distanciaKm, config = {}) {
    const {
        precoBase = 8.00,           // Bandeirada / preço de partida
        taxaInicialPorKm = 2.80,    // Preço por km em corridas muito curtas
        taxaDecaimento = 0.08,      // Quão rápido o preço por km cai (0.05 = lento, 0.12 = agressivo)
        precoMinimo = 12.00         // Valor mínimo da corrida
    } = config;

    if (distanciaKm <= 0) return precoMinimo;

    // Preço variável = integral da taxa marginal exponencial
    const precoVariavel = (taxaInicialPorKm / taxaDecaimento) * 
                         (1 - Math.exp(-taxaDecaimento * distanciaKm));

    let precoTotal = precoBase + precoVariavel;

    return Math.max(precoTotal, precoMinimo);
}
*/
/*
function calcularPrecoAcima15Km(distanciaKm, config = {}) {
    const {
        precoMinimo = 12.00,
        multiplicador = 1.0,
       } = config;

    let preco = 0;

    if (distanciaKm <= 2) {
        // Quadrática ajustada para os 3 pontos desejados
        const a = -0.95238;
        const b = 42.381;
        const c = -374.286;
        
        preco = a * distanciaKm * distanciaKm + b * distanciaKm + c;
    } else {
        // Linear após 25km (preço por km adicional menor)
        const precoAos25 = 90.0;
        const taxaPorKmAdicional = 1.80;   // Ajuste este valor conforme necessário
        
        preco = precoAos25 + taxaPorKmAdicional * (distanciaKm - 25);
    }

    // Aplicar piso mínimo
    preco = Math.max(preco, precoMinimo);
    
    // Multiplicador dinâmico (surge, chuva, horário de pico)
    preco = preco * multiplicador;

    //return Math.round(preco * 100) / 100;
    return preco
}
    */


