import Driver from '../models/driver.js';
import Ride from '../models/ride.js';
import bcryptjs from 'bcryptjs';
import jsonwebtoken from 'jsonwebtoken';
import { sendResetPasswordEmail } from '../util/sendEmail.js';
import { addDriverLog } from '../util/logs.js';
import { normalizeEmail } from '../util/normalizeEmail.js';
import crypto from 'crypto';



export const login =  async (req,res) => {

    const {password} = req.body;
    const email = normalizeEmail(req.body.email);

    

    if(!email || !password || email == '' || password == ''){
        return res.status(400).json({error: 'Campos obrigatórios não informados.'});
    }

    const driver = await Driver.findOne({ email }).select('name email telefone avatar veiculo online password doc pix ativo');

if(!driver){
    return res.status(400).json({error:'Nome de usuário e ou senha inválidos.'});
}

if(!driver.ativo){
    return res.status(400).json({error:'Nome de usuário e ou senha inválidos.'});
}

if(!bcryptjs.compareSync(password,driver.password)){
    return res.status(400).json({error:'Nome de usuário e ou senha inválidos.'});
    }

    const token = jsonwebtoken.sign({driverId: driver._id},process.env.JWT_SECRET_DRIVER);
   
    const { password:p, ...rest } = driver._doc;
    const ret = {...rest,token};
    addDriverLog(driver._id,'Login pela tela Login','');
    return res.status(200).json(ret);
}


export const setStatus =  async (req,res) => {

    const {driverId,online} = req.body;
    // trocar no futuro
    //const driverId = req.user.id;

    const driver = await Driver.findById(driverId);

    if(!driver){
        return res.status(404).json({message: "Driver não encontrado"});
    }

    driver.online = !driver.online;
    const updatedDriver = await driver.save();
    addDriverLog(driver._id,'Alterou seu Status',`O motorista agora está ${updatedDriver.online?'online':'offline'}`);
    return res.status(200).json({online:updatedDriver.online,message:"Driver status updated"});
  
}



export const getLocation =  async (req,res) => {

    const drivers = await Driver.find({online:true}).select('name avatar telefone veiculo position').sort({ name: 1 });;


    return res.status(200).json(drivers);


}

export const validateToken  = async (req,res) => {

    const {driverId} = req.body;
   

   const driver = await Driver.findById(driverId).select('name email telefone avatar veiculo online doc pix ativo');

   if (!driver) {
    return res.status(404).json({error: 'Usuário não encontrado.'});
  }

  if(!driver.ativo){
    return res.status(404).json({error: 'Usuário não encontrado.'});
 }
   addDriverLog(driver._id,'Login pela tela Preload','');
   return res.status(200).json(driver);
}

export const storePushToken =  async (req,res) => {

    const {driverId,pushToken} = req.body;


    const updatedDriver = await Driver.findByIdAndUpdate(driverId,{pushToken},{new:true});
    
    if(!updatedDriver){
        return res.status(404).json({mensagem: 'Falha ao atualizar push token.'});
    }
    return res.status(200).json({mensagem: 'Push Token Atualizado'});
 
}

export const update  = async (req,res) => {

    const {driverId,name,telefone,avatar} = req.body;

    if(!name || !telefone ||  name=='' || telefone ==''){
        return res.status(400).json({error: 'Campos obrigatórios não informados.'});
    }

  const updatedDriver = await Driver.findByIdAndUpdate(driverId,{name,telefone,avatar},{new:true}).select('name email telefone avatar veiculo online doc pix');
   if (!updatedDriver) {
     return res.status(404).json({error: 'Motorista não encontrado.'});
   }

   return res.status(200).json(updatedDriver);
}

export const updatePix  = async (req,res) => {

    const {driverId,favorecido,chave} = req.body;

    if(!favorecido || !chave ||  favorecido=='' || chave ==''){
        return res.status(400).json({error: 'Campos obrigatórios não informados.'});
    }
    const pix = {favorecido,chave};
    const updatedDriver = await Driver.findByIdAndUpdate(driverId,{pix},{new:true}).select('name email telefone avatar veiculo online doc pix');
    if (!updatedDriver) {
        return res.status(404).json({error: 'Motorista não encontrado.'});
      }
   
      return res.status(200).json(updatedDriver);


}

export const updateVeiculo  = async (req,res) => {

    const {driverId,modelo,cor,placa} = req.body;

    if(!modelo || !cor || !placa || modelo=='' || cor =='' || placa ==''){
        return res.status(400).json({error: 'Campos obrigatórios não informados.'});
    }

    const veiculo = {modelo,cor,placa};

    const updatedDriver = await Driver.findByIdAndUpdate(driverId,{veiculo},{new:true}).select('name email telefone avatar veiculo online doc pix');
    if (!updatedDriver) {
        return res.status(404).json({error: 'Motorista não encontrado.'});
      }
   
      return res.status(200).json(updatedDriver);


}

export const driverRides = async (req,res) => {

    const {driverId} = req.body;

    const rides = await Ride.find({driver:driverId}).select('data status origem destino').sort({data: 'desc'});


    return res.status(200).json(rides);

}

// limite de códigos errados antes de descartar o código de recuperação
const MAX_TENTATIVAS_CODIGO = 5;

export const requestEmailPassword = async (req,res) => {

    const email = normalizeEmail(req.body.email);

    // mesma resposta para e-mail existente ou não, para não revelar quem tem cadastro
    const respostaPadrao = {mensagem:'Solicitação de alteração de senha recebida.'};

    if (!email) {
        return res.status(200).json(respostaPadrao);
    }

    const driver = await Driver.findOne({ email }).select('name resetPasswordCode');

    if(!driver){
        return res.status(200).json(respostaPadrao);
    }


    const resetPasswordCode = generateVerificationCode();
    driver.resetPasswordCode = resetPasswordCode;
    driver.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000); // válido por 15 minutos
    driver.resetPasswordAttempts = 0;
    await driver.save();
    sendResetPasswordEmail(email,resetPasswordCode);
    
    return res.status(200).json(respostaPadrao);
}

export const resetPassword = async (req,res) => {

    const {code,password} = req.body;
    const email = normalizeEmail(req.body.email);

    // só aceita texto, barra null e objetos como {"$ne": null}
    if (!email || typeof code !== 'string' || typeof password !== 'string' || code.length !== 6) {
        return res.status(400).json({mensagem:'Código de verificação inválido.'});
    }

    const salt = bcryptjs.genSaltSync(10);
    const password_hash = bcryptjs.hashSync(password,salt);

    // troca a senha só se o código bate, ainda está na validade e não passou do limite de tentativas,
    // tudo numa operação atômica (duas requisições ao mesmo tempo não usam o mesmo código)
    const alterado = await Driver.findOneAndUpdate(
        { email, resetPasswordCode: code, resetPasswordExpires: { $gt: new Date() },
          resetPasswordAttempts: { $not: { $gte: MAX_TENTATIVAS_CODIGO } } },   // aceita campo ausente
        { $set: { password: password_hash, resetPasswordCode: null, resetPasswordExpires: null, resetPasswordAttempts: 0 } }
    );

    if (alterado) {
        return res.status(200).json({mensagem:'Senha alterada com sucesso.'});
    }

    // errou: conta a tentativa e, na 5ª, descarta o código (é preciso pedir outro)
    const conta = await Driver.findOneAndUpdate(
        { email, resetPasswordCode: { $ne: null } },
        { $inc: { resetPasswordAttempts: 1 } },
        { new: true }
    ).select('resetPasswordAttempts');

    if (conta && conta.resetPasswordAttempts >= MAX_TENTATIVAS_CODIGO) {
        await Driver.updateOne({ _id: conta._id }, { $set: { resetPasswordCode: null, resetPasswordExpires: null } });
    }

    return res.status(400).json({mensagem:'Código de verificação inválido.'});
}



const generateVerificationCode = () =>
    crypto.randomInt(0, 1000000).toString().padStart(6, '0');


export const getGanhos2 = async (req, res) => {
  try {
    const { driverId } = req.body;

    // Datas calculadas no horário de Brasília (UTC-3, sem horário de verão)
    const OFFSET_SP = 3 * 60 * 60 * 1000;
    const agoraSP = new Date(Date.now() - OFFSET_SP);   // campos UTC = relógio de Brasília
    const ano = agoraSP.getUTCFullYear();
    const mes = agoraSP.getUTCMonth();
    const dia = agoraSP.getUTCDate();
    const meiaNoiteSP = (a, m, d) => new Date(Date.UTC(a, m, d, 3, 0, 0)); // 00:00 em SP = 03:00 UTC

    // Dia: 00:00 às 23:59:59.999 de hoje em Brasília
    const startOfDay = meiaNoiteSP(ano, mes, dia);
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000 - 1);

    // Consultar corridas do dia
    const todayRides = await Ride.find({
      driver: driverId,
      status: 5,
      data: { $gte: startOfDay, $lte: endOfDay },
    }).select('data valorDriver');
    const todayTotal = todayRides.reduce((n, { valorDriver }) => n + valorDriver, 0);

    // Semana: desde segunda-feira 00:00 em Brasília (domingo conta na semana que começou segunda)
    const diasDesdeSegunda = (agoraSP.getUTCDay() + 6) % 7;
    const startOfWeek = meiaNoiteSP(ano, mes, dia - diasDesdeSegunda);

    // Consultar corridas da semana
    const weekRides = await Ride.find({
      driver: driverId,
      status: 5,
      data: { $gte: startOfWeek, $lte: endOfDay },
    }).select('data valorDriver');
    const totalWeek = weekRides.reduce((n, { valorDriver }) => n + valorDriver, 0);

    // Mês: desde o dia 1º 00:00 em Brasília
    const startOfMonth = meiaNoiteSP(ano, mes, 1);

    // Consultar corridas do mês
    const monthRides = await Ride.find({
      driver: driverId,
      status: 5,
      data: { $gte: startOfMonth, $lte: endOfDay },
    }).select('data valorDriver');
    const totalMonth = monthRides.reduce((n, { valorDriver }) => n + valorDriver, 0);

    // Retornar resultados
    const hoje = { valor: todayTotal, corridas: todayRides.length };
    const semana = { valor: totalWeek, corridas: weekRides.length };
    const mesAtual = { valor: totalMonth, corridas: monthRides.length };

    return res.status(200).json({ hoje, semana, mes: mesAtual });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Erro ao buscar ganhos', error });
  }
};


// Distância entre dois pontos (Haversine)
function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Raio da Terra em km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon/2) * Math.sin(dLon/2);
  
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}


// Define quantos motoristas mais próximos podem ver a corrida
function getMaxVisiblePosition(elapsedSeconds) {
  const initialBatch = 3;
  const batchSize = 2;
  const stepSeconds = 15;

  if (elapsedSeconds < 0) return 0;

  const steps = Math.floor(elapsedSeconds / stepSeconds);
  let visible = initialBatch + (steps * batchSize);

  // Após 75-90 segundos, libera para todos (máximo ~20 motoristas)
  return Math.min(visible, 20);
}

/*
export const updateLocation_old = async (req, res) => {
  const { driverId, position } = req.body;

  if (!position?.latitude || !position?.longitude) {
    return res.status(400).json({ message: "Posição inválida" });
  }

  // 1. Atualiza a posição do motorista
  const updatedDriver = await Driver.findByIdAndUpdate(
    driverId,
    { 
      position, 
      online: true,
    },
    { new: true }
  );

  if (!updatedDriver) {
    return res.status(404).json({ message: "Motorista não encontrado" });
  }
  console.log('Atualização de Localização recebida. Motorista:', updatedDriver.name);
  // 2. Busca TODOS os motoristas online (precisamos deles para ordenar)
  const onlineDrivers = await Driver.find({ 
    online: true,
    "position.latitude": { $exists: true },
    "position.longitude": { $exists: true }
  }).select('_id position');
  console.log('Motoristas online:', onlineDrivers.length);
  

  // 3. Busca as corridas abertas
  const rides = await Ride.find({ status: 0 })
    .populate('passenger', 'name avatar rating')
    .populate('pagamento', 'nome')
    .select('data distancia duracao valor origem destino');
  console.log('Corridas abertas', rides);
  const now = new Date();

  // 4. Processa cada corrida
  const visibleRides = rides.map(ride => {
    const origem = ride.origem;

    // Calcula a distância de TODOS os motoristas online até a origem da corrida
    const driversWithDistance = onlineDrivers.map(driver => {
      const dLat = driver.position.latitude;
      const dLon = driver.position.longitude;

      const distanceKm = haversineDistance(dLat,dLon,origem.latitude, origem.longitude);

      return {driverId: driver._id,distanceKm: distanceKm};
    });

    // Ordena os motoristas do mais próximo para o mais distante
    driversWithDistance.sort((a, b) => a.distanceKm - b.distanceKm);

    // Calcula há quanto tempo a corrida está aberta
    const elapsedSeconds = (now - new Date(ride.data)) / 1000;

    // Define quantos motoristas mais próximos podem ver esta corrida
    const maxVisiblePosition = getMaxVisiblePosition(elapsedSeconds);

    // Verifica se o motorista atual está entre os "N" mais próximos permitidos
    const driverPositionInList = driversWithDistance.findIndex(
      d => d.driverId.toString() === driverId.toString()
    ) + 1; // +1 porque findIndex começa em 0

    const isVisible = driverPositionInList <= maxVisiblePosition;

    return {
      ...ride.toObject(),
      distanceToDriverKm: Number(
        driversWithDistance.find(d => d.driverId.toString() === driverId.toString())?.distanceKm.toFixed(3) || 999
      ),
      elapsedSeconds: Math.floor(elapsedSeconds),
      isVisible
    };
  })
  // Filtra apenas as corridas que este motorista pode ver
  .filter(ride => ride.isVisible);

  // Ordena as corridas visíveis por distância (mais perto primeiro)
  visibleRides.sort((a, b) => a.distanceToDriverKm - b.distanceToDriverKm);
  console.log('Corridas visíveis para o motorista', visibleRides);
  return res.status(200).json(visibleRides);
};
*/
export const updateLocation = async (req, res) => {
  const { driverId, position } = req.body;

  if (!position?.latitude || !position?.longitude) {
    return res.status(400).json({ message: "Posição inválida" });
  }

  // 1. Atualiza a posição do motorista
  const updatedDriver = await Driver.findByIdAndUpdate(
    driverId,
    { 
      position, 
     // online: true,
    },
    { new: true }
  );

  if (!updatedDriver) {
    return res.status(404).json({ message: "Motorista não encontrado" });
  }

  console.log('Atualização de Localização recebida. Motorista:', updatedDriver.name);

  const now = new Date();

  // 2. Busca todas as corridas abertas (status 0)
  const allOpenRides = await Ride.find({ status: 0 })
    .populate('passenger', 'name avatar rating')
    .populate('pagamento', 'nome')
    .select('data distancia duracao valor origem destino driver');

  // 3. Separa as corridas em dois grupos
  const assignedRides = [];   // Corridas onde o passageiro já escolheu este motorista
  const openRides = [];       // Corridas abertas (sem motorista selecionado)

  allOpenRides.forEach(ride => {
    if (ride.driver && ride.driver.toString() === driverId) {
      assignedRides.push(ride);
    } else if (!ride.driver) {
      openRides.push(ride);
    }
  });

  console.log(`Corridas atribuídas: ${assignedRides.length} | Corridas abertas: ${openRides.length}`);

  // 4. Processa as corridas abertas (lógica antiga de proximidade + tempo)
  const visibleOpenRides = [];

  if (openRides.length > 0) {
    // Busca todos os motoristas online para calcular ranking de proximidade
    const onlineDrivers = await Driver.find({ 
      online: true,
      "position.latitude": { $exists: true },
      "position.longitude": { $exists: true }
    }).select('_id position');

    visibleOpenRides.push(...openRides.map(ride => {
      const origem = ride.origem;

      const driversWithDistance = onlineDrivers.map(driver => {
        const distanceKm = haversineDistance(
          driver.position.latitude,
          driver.position.longitude,
          origem.latitude,
          origem.longitude
        );
        return { driverId: driver._id, distanceKm };
      });

      driversWithDistance.sort((a, b) => a.distanceKm - b.distanceKm);

      const elapsedSeconds = (now - new Date(ride.data)) / 1000;
      const maxVisiblePosition = getMaxVisiblePosition(elapsedSeconds);

      const driverPositionInList = driversWithDistance.findIndex(
        d => d.driverId.toString() === driverId.toString()
      ) + 1;

      const isVisible = driverPositionInList <= maxVisiblePosition;

      return {
        ...ride.toObject(),
        distanceToDriverKm: Number(
          driversWithDistance.find(d => d.driverId.toString() === driverId.toString())?.distanceKm.toFixed(3) || 999
        ),
        elapsedSeconds: Math.floor(elapsedSeconds),
        isVisible
      };
    }).filter(ride => ride.isVisible));
  }

  // 5. Combina as corridas atribuídas + as abertas visíveis
  const visibleRides = [
    ...assignedRides.map(ride => ({
      ...ride.toObject(),
      distanceToDriverKm: 0,           // Prioridade máxima
      elapsedSeconds: 0,
      isVisible: true,
      isAssigned: true                 // Flag útil no frontend
    })),
    ...visibleOpenRides
  ];

  // 6. Ordena: primeiro as atribuídas, depois por distância
  visibleRides.sort((a, b) => {
    if (a.isAssigned && !b.isAssigned) return -1;
    if (!a.isAssigned && b.isAssigned) return 1;
    return (a.distanceToDriverKm || 999) - (b.distanceToDriverKm || 999);
  });

  console.log(`Total de corridas visíveis para o motorista: ${visibleRides.length}`);

  return res.status(200).json(visibleRides);
};
