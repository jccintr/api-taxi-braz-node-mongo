import jsonwebtoken from 'jsonwebtoken';


/*
 const AuthDriver = (req, res, next) => {
  
      const bearer = req.headers['authorization'];
      
    
      if (!bearer) {
        return res.status(401).json({error: 'Não autorizado'});
      }

      const token = bearer.split(' ')[1];

      try {
        var decoded = jsonwebtoken.verify(token,process.env.JWT_SECRET_DRIVER);
      } catch (error) {
        return res.status(401).json({error:"Não autorizado"});
      }
    req.body.driverId = decoded.driverId;
    // trocar no futuro
    //req.user = { id: decoded.driverId };

    next();

 
 
};
*/

import jsonwebtoken from 'jsonwebtoken';
import Driver from '../models/driver.js';

const AuthDriver = async (req, res, next) => {

    const bearer = req.headers['authorization'];

    if (!bearer) {
        return res.status(401).json({error: 'Não autorizado'});
    }

    const token = bearer.split(' ')[1];

    let decoded;
    try {
        decoded = jsonwebtoken.verify(token, process.env.JWT_SECRET_DRIVER);
    } catch (error) {
        return res.status(401).json({error: 'Não autorizado'});
    }

    // NOVO: motorista desativado pelo painel perde o acesso na hora,
    // mesmo com o app aberto e um token ainda válido
    const driver = await Driver.findById(decoded.driverId).select('ativo');
    if (!driver || driver.ativo === false) {
        return res.status(401).json({error: 'Não autorizado'});
    }

    req.body.driverId = decoded.driverId;
    // trocar no futuro
    //req.user = { id: decoded.driverId };

    next();
};

export default AuthDriver;
