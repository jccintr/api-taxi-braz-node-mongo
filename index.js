import 'express-async-errors';
import express from 'express';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import AdminRouter from './routes/adminRoutes.js';
import PagamentoRouter from './routes/pagamentoRoutes.js';
import PassengerRouter from './routes/passengerRoutes.js';
import DriverRouter from './routes/driverRoutes.js';
import RideRouter from './routes/rideRoutes.js';
//import BairrosRouter from './routes/bairroRoutes.js';
import websocket from './websocket.js';
import cors from 'cors';
import rateLimit from 'express-rate-limit';



dotenv.config();

const app = express();

app.set('trust proxy', 1); // para render
app.use(express.json());
app.use(express.urlencoded({ extended: true}))
app.use(cors({
  origin: '*'
}));

app.get('/', function(req, res) {
    res.send('Bem Vindo a Braz Driver API');
});
  app.get('/awake', function(req, res) {
    res.send('Hello !');
  });

  // Recuperação de senha: 5 tentativas a cada 15 min por IP
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: { error: 'Muitas tentativas. Aguarde alguns minutos.', mensagem: 'Muitas tentativas. Aguarde alguns minutos.' },
});

// Login: 20 tentativas a cada 15 min por IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { error: 'Muitas tentativas. Aguarde alguns minutos.' },
});

// Verificação de e-mail: 10 tentativas a cada 15 min por IP
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: 'Muitas tentativas. Aguarde alguns minutos.' },
});

// Pedido de corrida: 10 a cada 15 min por IP
const rideLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: 'Muitas tentativas. Aguarde alguns minutos.' },
});

// Cadastro de passageiro: 5 a cada hora por IP
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: { error: 'Muitas tentativas. Aguarde alguns minutos.' },
});

app.use(['/passengers/auth/verifyemail', '/passengers/auth/email/verify'], verifyLimiter);
app.use(['/passengers/auth/password', '/drivers/auth/password'], resetLimiter);
app.use(['/passengers/auth/login', '/drivers/auth/login', '/admin/auth/login'], loginLimiter);
app.post('/rides', rideLimiter);
app.post('/passengers/auth/register', registerLimiter);



  app.use(AdminRouter);
  app.use(PagamentoRouter);
  app.use(PassengerRouter);
  app.use(DriverRouter);
  app.use(RideRouter);
  //app.use(BairrosRouter);


  // NOVO: qualquer erro não tratado vira resposta 500, sem derrubar a API
app.use((err, req, res, next) => {
  console.error(`Erro em ${req.method} ${req.originalUrl}:`, err.message);
  if (res.headersSent) return next(err);
  return res.status(500).json({ error: 'Erro interno do servidor.', mensagem: 'Erro interno do servidor.' });
});
  

 

  async function connectDatabase() {

    await mongoose.connect(process.env.DB_CONNECTION_PROD).then(()=>{
        console.log('Conectado ao banco de dados com sucesso !');
    }).catch((error)=>{
        console.log("Falha ao conectar ao banco de dados.");
    })
  }



connectDatabase()

const server = app.listen(process.env.PORT,()=>{console.log('Servidor ouvindo a porta '+ process.env.PORT)});

const wss = websocket(server);

app.set("wss", wss);



// mantem o ws acordado
const keepAwake = () => {
  setInterval(async () => {
    try {
      await fetch('https://taxibraz.onrender.com/awake');
    } catch (error) {
      console.error('Erro ao fazer ping:', error);
    }
  }, 50000); //'50s'
};


// só na Render: localmente não faz ping na produção
if (process.env.RENDER) {
  keepAwake();
}




// NOVO: rede de segurança para erros fora das rotas (timers, WebSocket etc.)
process.on('unhandledRejection', (err) => {
  console.error('Promise rejeitada sem tratamento:', err);
});

