import bcryptjs from 'bcryptjs';
import jsonwebtoken from 'jsonwebtoken';
import Admin from '../models/admin.js';
import Passenger from '../models/passenger.js';
import Driver from '../models/driver.js';
import Ride from '../models/ride.js';
import mongoose from 'mongoose';
import { normalizeEmail } from '../util/normalizeEmail.js';
import { addDriverLog } from '../util/logs.js';



export const login =  async (req,res) => {

    const {email,password} = req.body;

    if(!email || !password || email == '' || password == ''){
        return res.status(400).json({error: 'Campos obrigatórios não informados.'});
    }

    const admin = await Admin.findOne({ email }).select('name email password');

if(!admin){
    return res.status(400).json({error:'Nome de usuário e ou senha inválidos.'});
}


if(!bcryptjs.compareSync(password,admin.password)){
    return res.status(400).json({error:'Nome de usuário e ou senha inválidos.'});
    }

    const token = jsonwebtoken.sign({adminId: admin._id},process.env.JWT_SECRET_ADMIN);
   

    const { password:p, ...rest } = admin._doc;
    const ret = {...rest,token};
    return res.status(200).json(ret);
}

export const store = async (req,res) => {
   
    const {name,email,password} = req.body;

    

      if(!name || !email || !password  || name=='' || email == '' || password == '' ){
          return res.status(400).json({error: 'Campos obrigatórios não informados.'});
      }

      const validateEmailRegex = /^\S+@\S+\.\S+$/;
      if(!validateEmailRegex.test(email)){
          return res.status(400).json({error: 'Email inválido.'});
      }

     
      const admin = await Admin.findOne({email});
      
      if (admin){
          return res.status(400).json({error: 'Email já cadastrado.'});
      }
     
      const salt = bcryptjs.genSaltSync(10);
      const password_hash = bcryptjs.hashSync(password,salt);
     
      const newAdmin = new Admin({name,email,password:password_hash});
      await newAdmin.save();
     
     
      // const { password:p, ...rest } = newPassenger._doc;
      return res.status(201).json({mensagem:'Conta de Administrador criada com sucesso.'});
     

  }

  export const storeDriver = async (req,res) => {
   
    const {name,password,telefone,doc,veiculo,pix} = req.body;
    const email = normalizeEmail(req.body.email);


      if(!name || !email || !password || !telefone  || !doc || name=='' || email == '' || password == '' || telefone =='' || doc ==''){
          return res.status(400).json({error: 'Campos obrigatórios não informados.'});
      }

      const validateEmailRegex = /^\S+@\S+\.\S+$/;
      if(!validateEmailRegex.test(email)){
          return res.status(400).json({error: 'Email inválido.'});
      }

     
      const driver = await Driver.findOne({email});
      
      if (driver){
          return res.status(400).json({error: 'Email já cadastrado.'});
      }

      const salt = bcryptjs.genSaltSync(10);
      const password_hash = bcryptjs.hashSync(password,salt);
      const newDriver = new Driver({name,email,password:password_hash,telefone,doc,veiculo,pix});
      await newDriver.save();
      const { password:p, ...rest } = newDriver._doc;
      return res.status(201).json(rest);
     

  }


  export const passengers = async (req,res) => {

    const passengers = await Passenger.find().select('name avatar rating email telefone').sort({name: 'asc'});
           
    return res.status(200).json(passengers);

  }

  export const drivers = async (req,res) => {

    const drivers = await Driver.find().select('name avatar rating pushToken online').sort({name: 'asc'});
           
    return res.status(200).json(drivers);

  }

  export const showDriver = async (req,res) => {

    const driverId = req.params.id;
    const driver = await Driver.findById(driverId).select('name email telefone doc veiculo pix ativo rating avatar');
           
    return res.status(200).json(driver);

  }

  export const updateDriver  = async (req,res) => {
    const driverId = req.params.id;
    const {name,telefone,doc,veiculo,pix,ativo} = req.body;

    if(!name || !telefone ||  name=='' || telefone ==''){
        return res.status(400).json({error: 'Campos obrigatórios não informados.'});
    }

  const dados = {name,telefone,doc,veiculo,pix,ativo};
  if (ativo === false) dados.online = false;
  const driver = await Driver.findByIdAndUpdate(driverId,dados,{new:true}).select('name');

 // const driver = await Driver.findByIdAndUpdate(driverId,{name,telefone,doc,veiculo,pix,ativo},{new:true}).select('name');
   if (!driver) {
     return res.status(404).json({error: 'Motorista não encontrado.'});
   }

   return res.status(200).json({mensagem:'Motorista alterado com sucesso.'});
}

export const showPassenger = async (req,res) => {

    const passengerId = req.params.id;
    const passenger = await Passenger.findById(passengerId).select('name email telefone doc ativo rating avatar');
           
    return res.status(200).json(passenger);

  }

  export const updatePassenger  = async (req,res) => {
    const passengerId = req.params.id;
    const {name,telefone,doc,ativo} = req.body;

    if(!name || !telefone ||  name=='' || telefone ==''){
        return res.status(400).json({error: 'Campos obrigatórios não informados.'});
    }

  const passenger = await Passenger.findByIdAndUpdate(passengerId,{name,telefone,doc,ativo},{new:true}).select('name');
   if (!passenger) {
     return res.status(404).json({error: 'Passageiro não encontrado.'});
   }

   return res.status(200).json({mensagem:'Passageiro alterado com sucesso.'});
}

export const getAllRides  = async (req,res) => { // cncluidas
   const page = req.query.page * 1 || 1;
   const pageSize = 10;
   const skip = ( page - 1 ) * pageSize;
   const totalDocuments = await Ride.countDocuments({status: 5});
   const pages = Math.ceil(totalDocuments / pageSize);


  const rides = await Ride.find({status: 5}).populate('passenger','name avatar').populate('driver','name avatar').select('data passenger driver status valor').sort({data: 'desc'}).skip(skip).limit(pageSize);
    
  return res.status(200).json({
    pages: pages,
    data: rides
  });

}
export const getPendingRides  = async (req,res) => {
   const page = req.query.page * 1 || 1;
   const pageSize = 10;
   const skip = ( page - 1 ) * pageSize;
   const totalDocuments = await Ride.countDocuments({status: 0});
   const pages = Math.ceil(totalDocuments / pageSize);

  const pendingRides = await Ride.find({status: 0}).populate('passenger','name avatar').select('data passenger driver valor').sort({data: 'desc'}).skip(skip).limit(pageSize);
  
  return res.status(200).json({
    pages: pages,
    data: pendingRides
  });

}

export const getIAcceptedRides  = async (req,res) => { // cncluidas
   const page = req.query.page * 1 || 1;
   const pageSize = 10;
   const skip = ( page - 1 ) * pageSize;
   const totalDocuments = await Ride.countDocuments({
         status: { $gte: 1, $lte: 3 },
  });
  const pages = Math.ceil(totalDocuments / pageSize);


  const rides = await Ride.find({status: { $gte: 1, $lte: 3 }}).populate('passenger','name avatar').populate('driver','name avatar').select('data passenger driver status valor').sort({data: 'desc'}).skip(skip).limit(pageSize);
    
  return res.status(200).json({
    pages: pages,
    data: rides
  });

}

export const getInProgressRides  = async (req,res) => { // cncluidas
   const page = req.query.page * 1 || 1;
   const pageSize = 10;
   const skip = ( page - 1 ) * pageSize;
   const totalDocuments = await Ride.countDocuments({status: 4});
   const pages = Math.ceil(totalDocuments / pageSize);


  const rides = await Ride.find({status: 4}).populate('passenger','name avatar').populate('driver','name avatar').select('data passenger driver status valor').sort({data: 'desc'}).skip(skip).limit(pageSize);
    
  return res.status(200).json({
    pages: pages,
    data: rides
  });

}
export const getCancelledRides  = async (req,res) => {
   const page = req.query.page * 1 || 1;
   const pageSize = 10;
   const skip = ( page - 1 ) * pageSize;
   const totalDocuments = await Ride.countDocuments({status: -2});
   const pages = Math.ceil(totalDocuments / pageSize);

  const cancelledRides = await Ride.find({status: -2}).populate('passenger','name avatar').populate('driver','name avatar').select('data passenger driver valor').sort({data: 'desc'}).skip(skip).limit(pageSize);
  
  return res.status(200).json({
    pages: pages,
    data: cancelledRides
  });

}

export const getSolicitedRides  = async (req,res) => {
  const page = req.query.page * 1 || 1;
  const pageSize = 10;
  const skip = ( page - 1 ) * pageSize;
  const totalDocuments = await Ride.countDocuments({status: -1});
  const pages = Math.ceil(totalDocuments / pageSize);

  const solicitedRides = await Ride.find({status: -1}).populate('passenger','name avatar').populate('driver','name avatar').select('data passenger driver valor').sort({data: 'desc'}).skip(skip).limit(pageSize);
  
  return res.status(200).json({
    pages: pages,
    data: solicitedRides
  });

}

export const getRideDetail  = async (req,res) => {
  
  const rideId = req.params.id;

  const ride = await Ride.findById(rideId).populate('passenger','name avatar rating').populate('driver','name avatar rating').populate('pagamento','nome').select('data driver status origem destino distancia duracao valor valorPlataforma veiculo passengerRating driverRating events motivoCancelamento messages');
      

  return res.status(200).json(ride);

}

export const getRidesByPassenger  = async (req,res) => {
  const passengerId = req.params.id;
  const passenger = await Passenger.findById(passengerId).select('name email telefone createdAt avatar');

  if(!passenger) {
    return res.status(404).json({error:'Passageiro não encontrado.'});
  }

  const rides = await Ride.find({passenger:passengerId}).select('data status origem destino driver valor').populate('driver','name avatar').sort({data: 'desc'});
  
  const response = {
    passenger: passenger,
    rides: rides
  };
  return res.status(200).json(response);
}

export const getRidesByDriver  = async (req,res) => {
  const driverId = req.params.id;
  const driver = await Driver.findById(driverId).select('name email telefone createdAt avatar');

  if(!driver) {
    return res.status(404).json({error:'Motorista não encontrado.'});
  }

  const rides = await Ride.find({driver:driverId}).select('data status origem destino passenger valor').populate('passenger','name avatar').sort({data: 'desc'});
  
  const response = {
    driver: driver,
    rides: rides
  };
  return res.status(200).json(response);
}

export const getDashboardData  = async (req,res) => {

  const registeredPassengers = await Passenger.countDocuments();
  const registeredDrivers = await Driver.countDocuments();
  const driversOnline = await Driver.countDocuments({online:true});
  const solicitedRides = await Ride.countDocuments({status: -1});
  const cancelledRides = await Ride.countDocuments({status: -2});
  const inProgressRides = await Ride.countDocuments({status: 4});
  const completedRides = await Ride.countDocuments({status: 5});

  
  const completedRidesPerDayTotalValue = await valorTotalCorridasPorDia();
  const completedRidesPerWeekTotalValue = await valorTotalCorridasPorSemana();
   const completedRidesPerMonthTotalValue = await valorTotalCorridasPorMes();



  const dashboard = {
    registeredPassengers,
    registeredDrivers,
    driversOnline,
    solicitedRides,
    cancelledRides,
    inProgressRides,
    completedRides,
    completedRidesPerDayTotalValue,
    completedRidesPerWeekTotalValue,
    completedRidesPerMonthTotalValue
  };

  return res.status(200).json(dashboard);

}

export const sendPushMessageToAllDrivers = async (req,res) => {

  const {title,body} = req.body;

  const drivers = await Driver.find(
    { ativo: true, pushToken: { $nin: [null, ''] } },
    'pushToken'  
  );

  if(drivers.length === 0){
    return res.status(400).json({error:'Nenhum motorista com push token encontrado.'});
  }

  const toDrivers = [];
    drivers.forEach((driver)=>{
        toDrivers.push(driver.pushToken);
    });

    const notificationSent = await sendPushNotificationToAllDrivers(toDrivers,title,body);
    if (!notificationSent) {
        return res.status(500).json({error:'Falha ao enviar notificações.'});
    }
    return res.status(200).json({mensagem:'Notificações enviadas com sucesso.'});
  
}
export const sendPushMessage = async (req,res) => {

    const {driverId,title,body} = req.body;


    if (!mongoose.Types.ObjectId.isValid(driverId)) {
        return res.status(400).json({ 
            error: 'driverId inválido. Deve ser um ID do MongoDB válido.' 
        });
    }

    const driver = await Driver.findById(driverId).select('pushToken');
    if(!driver){
        return res.status(404).json({error:'Motorista nao encontrado.'});
    }
    if(!driver.pushToken){
        return res.status(400).json({error:'Motorista não possui push token.'});
    }
    const notificationSent = await sendPushNotificationToDriver(driver.pushToken,title,body);
    if (!notificationSent) {
        return res.status(500).json({error:'Falha ao enviar notificação.'});
    }
    return res.status(200).json({mensagem:'Notificação enviada com sucesso.'});
}

async function sendPushNotificationToAllDrivers(toDrivers,title,body) {
    const sound = 'default';
    const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({to:toDrivers,sound,title,body})
    });

    if (!response.ok) {
        return false;
    } else {
        return true;
    }
}
async function sendPushNotificationToDriver(pushToken,title,body) {
    const sound = 'default';
    const toDrivers = [];
    toDrivers.push(pushToken);

    const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({to:toDrivers,sound,title,body})
    });

    if (!response.ok) {
        return false;
    } else {
        return true;
    }
}

// ---- Datas no horário de Brasília -------------------------------------------------------
// O servidor roda em UTC. new Date() + setHours() usa o relógio do servidor, e depois das 21h
// em Brasília o "hoje" já virava o dia seguinte. Brasília é UTC-3 o ano todo (sem horário de verão),
// então meia-noite em Brasília = 03:00 UTC. Mesma conta usada em DriverController.getGanhos2.
const OFFSET_SP = 3 * 60 * 60 * 1000;
const UM_DIA = 24 * 60 * 60 * 1000;

// ano, mês (0-11), dia e dia da semana (0 = domingo) de agora, no relógio de Brasília
function agoraEmSP() {
  const sp = new Date(Date.now() - OFFSET_SP); // os campos UTC deste objeto são o relógio de Brasília
  return { ano: sp.getUTCFullYear(), mes: sp.getUTCMonth(), dia: sp.getUTCDate(), diaSemana: sp.getUTCDay() };
}

// 00:00 em Brasília do dia informado (aceita dia 0 ou negativo: o Date.UTC ajusta o mês)
function meiaNoiteSP(ano, mes, dia) {
  return new Date(Date.UTC(ano, mes, dia, 3, 0, 0, 0));
}

async function valorTotalCorridasPorDia() {
  // Hoje em Brasília: 00:00 até 23:59:59.999
  const { ano, mes, dia } = agoraEmSP();
  const inicioDoDia = meiaNoiteSP(ano, mes, dia);
  const fimDoDia = new Date(inicioDoDia.getTime() + UM_DIA - 1);

  const resultado = await Ride.aggregate([
    {
      $match: {
        data: { $gte: inicioDoDia, $lte: fimDoDia },
        status: 5  // corridas concluidas
      }
    },
    {
      $group: {
        _id: null,
        totalValor: { $sum: "$valor" }
      }
    }
  ]);

  const total = resultado.length > 0 ? resultado[0].totalValor : 0;

  return total;
}

async function valorTotalCorridasPorSemana() {
  // Semana em Brasília: segunda 00:00 até domingo 23:59:59.999
  const { ano, mes, dia, diaSemana } = agoraEmSP(); // 0 = domingo, 1 = segunda, ..., 6 = sábado
  const diasDesdeSegunda = (diaSemana + 6) % 7;      // domingo volta 6 dias
  const inicioSemana = meiaNoiteSP(ano, mes, dia - diasDesdeSegunda);
  const fimSemana = new Date(inicioSemana.getTime() + 7 * UM_DIA - 1);

  const resultado = await Ride.aggregate([
    {
      $match: {
        data: { $gte: inicioSemana, $lte: fimSemana }, // inclui o domingo
        status: 5
      }
    },
    {
      $group: {
        _id: null,
        totalValor: { $sum: "$valor" }
      }
    }
  ]);

  const total = resultado.length > 0 ? resultado[0].totalValor : 0;
  
  return total;
}

async function valorTotalCorridasPorMes() {
  // Mês atual em Brasília: dia 1º 00:00 até o último dia 23:59:59.999
  const { ano, mes } = agoraEmSP();
  const inicioMes = meiaNoiteSP(ano, mes, 1);
  const fimMes = new Date(meiaNoiteSP(ano, mes + 1, 1).getTime() - 1);

  const resultado = await Ride.aggregate([
    {
      $match: {
        data: { $gte: inicioMes, $lte: fimMes },
        status: 5
      }
    },
    {
      $group: {
        _id: null,
        totalValor: { $sum: "$valor" }
      }
    }
  ]);

  const total = resultado.length > 0 ? resultado[0].totalValor : 0;
 
  return total;
}

 export const deleteRide = async (req, res) => {
  const id = req.params.id;

  try {
    const deleted = await Ride.findByIdAndDelete(id);

    // Se não encontrou a corrida
    if (!deleted) {
      return res.status(404).json({ error: 'Corrida não encontrada.' });
    }

    // Sucesso - sem conteúdo
    return res.status(204).send();

  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Erro interno no servidor.' });
  }
};

export const toggleDriverStatus =  async (req,res) => {

  const driverId = req.params.id;

  if (!mongoose.Types.ObjectId.isValid(driverId)) {
        return res.status(400).json({ 
            message: "ID inválido. O driverId deve ser um MongoDB ObjectId válido." 
        });
    }

  const driver = await Driver.findById(driverId);

   if(!driver){
        return res.status(404).json({message: "Driver não encontrado"});
    }

    driver.online = !driver.online;
    const updatedDriver = await driver.save();
    addDriverLog(driverId,'Teve seu Status alterado pelo operador',`O motorista agora está ${updatedDriver.online?'online':'offline'}`);
    return res.status(200).json({online:updatedDriver.online,message:"Driver status updated"});

}

export const monthlyRideReport = async (req, res) => {
    try {
        let { month, year } = req.query;

        // Default: mês e ano atual (no horário de Brasília)
        const agora = agoraEmSP();
        if (!month) month = agora.mes + 1; // 1-12
        if (!year) year = agora.ano;

        month = parseInt(month);
        year = parseInt(year);

        // Validação básica
        if (month < 1 || month > 12 || year < 2000) {
            return res.status(400).json({ error: 'Mês ou ano inválido.' });
        }

        // Período: início e fim do mês no horário de Brasília
        const startDate = meiaNoiteSP(year, month - 1, 1);
        const endDate = new Date(meiaNoiteSP(year, month, 1).getTime() - 1);

        // === QUANTIDADES GERAIS ===
        const completedCount = await Ride.countDocuments({
            data: { $gte: startDate, $lte: endDate },
            status: 5
        });

        const cancelledByDriverCount = await Ride.countDocuments({
            data: { $gte: startDate, $lte: endDate },
            status: -2
        });

        const cancelledByPassengerCount = await Ride.countDocuments({
            data: { $gte: startDate, $lte: endDate },
            status: -1
        });

        // === DADOS DAS CORRIDAS FINALIZADAS ===
        const completedRides = await Ride.find({
            data: { $gte: startDate, $lte: endDate },
            status: 5
        }).populate('driver', 'name');

        const totalFaturado = completedRides.reduce((sum, ride) => sum + (ride.valor || 0), 0);

        // Agrupar corridas por motorista
        const driverStats = {};
        completedRides.forEach(ride => {
            if (ride.driver) {
                const driverName = ride.driver.name || 'Motorista sem nome';
                driverStats[driverName] = (driverStats[driverName] || 0) + 1;
            }
        });

        // Converter para array ordenada por quantidade
        const corridasPorMotorista = Object.entries(driverStats)
            .sort((a, b) => b[1] - a[1])
            .map(([name, count]) => ({ nome: name, quantidade: count }));

        const motoristasUnicos = Object.keys(driverStats).length;

        return res.status(200).json({
            periodo: `${month.toString().padStart(2, '0')}/${year}`,
            corridasFinalizadas: completedCount,
            canceladasMotorista: cancelledByDriverCount,
            canceladasPassageiro: cancelledByPassengerCount,
            totalFaturado: totalFaturado,
            motoristasUnicos: motoristasUnicos,
            corridasPorMotorista: corridasPorMotorista
        });

    } catch (error) {
        console.error(error);
        return res.status(500).json({ error: 'Erro interno ao gerar relatório.' });
    }
};

export const getMapData =  async (req,res) => {

    const drivers = await Driver.find({online:true}).select('name veiculo position').sort({ name: 1 });;
    const pendingRides = await Ride.find({status: 0}).select('data passenger origem').populate('passenger','name avatar');
    const acceptedRides = await Ride.find({status: { $gte: 1, $lte: 3 }}).select('data passenger driver origem').populate('passenger','name avatar').populate('driver','name');
  
  
  return res.status(200).json({
    drivers: drivers,
    pendingRides: pendingRides,
    acceptedRides: acceptedRides
  });

 

}



  