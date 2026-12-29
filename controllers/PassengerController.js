import bcryptjs from 'bcryptjs';
import jsonwebtoken from 'jsonwebtoken';
import Passenger from '../models/passenger.js';
import Ride from '../models/ride.js';
import { sendVerificationEmail,sendResetPasswordEmail } from '../util/sendEmail.js';
import { addLog } from '../util/logs.js';
import { normalizeEmail } from '../util/normalizeEmail.js';
import crypto from 'crypto';


    export const login =  async (req,res) => {

        const {password} = req.body;
        const email = normalizeEmail(req.body.email);

        if(!email || !password || email == '' || password == ''){
            return res.status(400).json({error: 'Campos obrigatórios não informados.'});
        }

        const passenger = await Passenger.findOne({ email }).select('name email telefone password avatar doc ativo emailVerifiedAt');

    if(!passenger){
        return res.status(400).json({error:'Nome de usuário e ou senha inválidos.'});
    }

    if(!passenger.ativo){
        return res.status(400).json({error:'Nome de usuário e ou senha inválidos.'});
    }

    if(!bcryptjs.compareSync(password,passenger.password)){
        return res.status(400).json({error:'Nome de usuário e ou senha inválidos.'});
    }

    // Verifica se é a primeira corrida concluída
    const totalRidesFinished = await Ride.countDocuments({
        passenger: passenger._id,
        status: 5
    });

        const token = jsonwebtoken.sign({passengerId: passenger._id},process.env.JWT_SECRET_PASSENGER);
        const { password:p, ...rest } = passenger._doc;
        const ret = {
            ...rest,
            token,
            firstRide: false // totalRidesFinished === 0  // true = tem direito ao desconto
        };
        addLog(passenger._id,'Login pela tela Login','');
        return res.status(200).json(ret);
    }


    export const store = async (req,res) => {
   
      const {name,password,telefone,doc} = req.body;
      const email = normalizeEmail(req.body.email);

       

        if(!name || !email || !password || !telefone || !doc || name=='' || email == '' || password == '' || telefone =='' || doc ==''){
            return res.status(400).json({error: 'Campos obrigatórios não informados.'});
        }

        const validateEmailRegex = /^\S+@\S+\.\S+$/;
        if(!validateEmailRegex.test(email)){
            return res.status(400).json({error: 'Email inválido.'});
        }

       
        const passenger = await Passenger.findOne({email});
        
        if (passenger){
            return res.status(400).json({error: 'Email já cadastrado.'});
        }
        // para bloquear novos cadastros
        //return res.status(400).json({error: 'Campos obrigatórios não informados.'});

        const salt = bcryptjs.genSaltSync(10);
        const password_hash = bcryptjs.hashSync(password,salt);
       
        const emailVerificationCode = generateVerificationCode();

        const newPassenger = new Passenger({name,email,password:password_hash,telefone,doc,emailVerificationCode});
        await newPassenger.save();
        sendVerificationEmail(newPassenger.email,emailVerificationCode);
       
        // const { password:p, ...rest } = newPassenger._doc;
        addLog(newPassenger._id,"Novo Cadastro","");
        return res.status(201).json({mensagem:'Conta criada com sucesso.'});
       

    }

    export const validateToken  = async (req,res) => {

        const {passengerId} = req.body;
        // trocar no futuro
        //const passengerId = req.user.id;
       
    
       const passenger = await Passenger.findById(passengerId).select('name email telefone avatar doc ativo emailVerifiedAt');
    
       if (!passenger) {
         return res.status(404).json({error: 'Usuário não encontrado.'});
       }

       if (!passenger.ativo) {
        return res.status(404).json({error: 'Usuário não encontrado.'});
      }

       // Verifica se é a primeira corrida concluída
        const totalRidesFinished = await Ride.countDocuments({
            passenger: passenger._id,
            status: 5
        });
         const ret = {
             ...passenger._doc,
            firstRide: false //totalRidesFinished === 0  // true = tem direito ao desconto
        };
      addLog(passenger._id,'Login pela tela Preload','');
       return res.status(200).json(ret);
    }


    export const update  = async (req,res) => {

        const {passengerId,name,telefone,avatar} = req.body;

        if(!name || !telefone ||  name=='' || telefone ==''){
            return res.status(400).json({error: 'Campos obrigatórios não informados.'});
        }

      const updatedPassenger = await Passenger.findByIdAndUpdate(passengerId,{name,telefone,avatar},{new:true}).select('name email telefone avatar doc');
       if (!updatedPassenger) {
         return res.status(404).json({error: 'Usuário não encontrado.'});
       }
       addLog(passengerId,'Atualizou o seu dados de perfil','');
       return res.status(200).json(updatedPassenger);
    }

    export const passengerRides = async (req,res) => {

        const {passengerId} = req.body;
    
        const rides = await Ride.find({passenger:passengerId}).select('data status origem destino valor').sort({data: 'desc'}); // valor: mostrado na lista do histórico
        addLog(passengerId,'Acessou histórico de corridas','');  
        return res.status(200).json(rides);
    
    }

    export const sendVerifyEmail = async (req,res) => {
        const {passengerId} = req.body;

        // pesquisar pelo pax
        const passenger = await Passenger.findById(passengerId).select('email emailVerificationCode');
        // gerar novo codigo (criar funcao para isto)
        const emailVerificationCode = generateVerificationCode();
        //salvar no bd
        passenger.emailVerificationCode = emailVerificationCode;
        await passenger.save();
        //enviar o email com o codigo (criar funcao para isto)
        sendVerificationEmail(passenger.email,emailVerificationCode);
       
        return res.status(200).json({mensagem:'Código de verificação enviado com sucesso.'});
    }
    export const verifyEmail = async (req,res) => {

    const {passengerId,code} = req.body;

    if (typeof code !== 'string' || code.trim().length !== 6) {
        return res.status(401).json({error:'Código de verificação inválido.'});
    }

    const passenger = await Passenger.findById(passengerId).select('name email telefone avatar doc emailVerificationCode emailVerifiedAt');

    if (!passenger || !passenger.emailVerificationCode || passenger.emailVerificationCode !== code.trim()) {
        return res.status(401).json({error:'Código de verificação inválido.'});
    }

    passenger.emailVerifiedAt = new Date();
    passenger.emailVerificationCode = null;   // código só vale uma vez
    await passenger.save();
    addLog(passenger._id,'Ativou a sua conta','');
    return res.status(200).json(passenger);
}

/*
    export const requestEmailPassword = async (req,res) => {

        const {email} = req.body;

        const passenger = await Passenger.findOne({ email }).select('name resetPasswordCode');

        if(!passenger){
            return res.status(404).json({error:'Registro não encontrado.'});
        }
        
        const resetPasswordCode = generateVerificationCode();
        passenger.resetPasswordCode = resetPasswordCode;
        await passenger.save();
        sendResetPasswordEmail(email,resetPasswordCode);
        
        return res.status(200).json({mensagem:'Solicitação de alteração de senha recebida.'});
    }

    export const resetPassword = async (req,res) => {

        const {email,code,password} = req.body;

         // NOVO: só aceita texto, barra null e objetos como {"$ne": null}
        if (typeof email !== 'string' || typeof code !== 'string' || typeof password !== 'string' || code.length !== 6) {
            return res.status(400).json({mensagem:'Código de verificação inválido.'});
        }

        const passenger = await Passenger.findOne({ email }).select('resetPasswordCode password');

        if(!passenger){
            return res.status(404).json({mensagem:'Passageiro não encontrado.'});
        }
        // ALTERADO: exige que exista um código pedido de verdade
        if(!passenger.resetPasswordCode || passenger.resetPasswordCode !== code){
          return res.status(400).json({mensagem:'Código de verificação inválido.'});
        }

        const salt = bcryptjs.genSaltSync(10);
        const password_hash = bcryptjs.hashSync(password,salt);
        passenger.password = password_hash;
        passenger.resetPasswordCode = null;
        await passenger.save();

        return res.status(200).json({mensagem:'Senha alterada com sucesso.'});


    }
*/
   
    // limite de códigos errados antes de descartar o código de recuperação
    const MAX_TENTATIVAS_CODIGO = 5;

    export const requestEmailPassword = async (req,res) => {

        const email = normalizeEmail(req.body.email);

        // NOVO: mesma resposta para e-mail existente ou não, para não revelar quem tem cadastro
        const respostaPadrao = {mensagem:'Solicitação de alteração de senha recebida.'};

        // NOVO: só aceita texto, barra objetos como {"$ne": null}
        if (!email) {
            return res.status(200).json(respostaPadrao);
        }

        const passenger = await Passenger.findOne({ email }).select('name resetPasswordCode');

        // ALTERADO: era 404 'Registro não encontrado.'
        if(!passenger){
            return res.status(200).json(respostaPadrao);
        }
        
        const resetPasswordCode = generateVerificationCode();
        passenger.resetPasswordCode = resetPasswordCode;
        passenger.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000); // válido por 15 minutos
        passenger.resetPasswordAttempts = 0;
        await passenger.save();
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
        const alterado = await Passenger.findOneAndUpdate(
            { email, resetPasswordCode: code, resetPasswordExpires: { $gt: new Date() },
              resetPasswordAttempts: { $not: { $gte: MAX_TENTATIVAS_CODIGO } } },   // aceita campo ausente
            { $set: { password: password_hash, resetPasswordCode: null, resetPasswordExpires: null, resetPasswordAttempts: 0 } }
        );

        if (alterado) {
            return res.status(200).json({mensagem:'Senha alterada com sucesso.'});
        }

        // errou: conta a tentativa e, na 5ª, descarta o código (é preciso pedir outro)
        const conta = await Passenger.findOneAndUpdate(
            { email, resetPasswordCode: { $ne: null } },
            { $inc: { resetPasswordAttempts: 1 } },
            { new: true }
        ).select('resetPasswordAttempts');

        if (conta && conta.resetPasswordAttempts >= MAX_TENTATIVAS_CODIGO) {
            await Passenger.updateOne({ _id: conta._id }, { $set: { resetPasswordCode: null, resetPasswordExpires: null } });
        }

        return res.status(400).json({mensagem:'Código de verificação inválido.'});
    }

    const generateVerificationCode = () =>
    crypto.randomInt(0, 1000000).toString().padStart(6, '0');
    
    
    