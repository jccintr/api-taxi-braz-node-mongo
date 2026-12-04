import { WebSocketServer,WebSocket } from 'ws';
import jsonwebtoken from 'jsonwebtoken';




const websocket = (server) => {

  const wss = new WebSocketServer({server});


wss.on('connection', (ws, req) => {

   console.log('cliente conectado ao ws');
   //console.log(req.url);
   const token = req.url.substring(1);

   // token inválido fecha só esta conexão, sem derrubar o servidor
   let decoded;
   try {
      decoded = jsonwebtoken.verify(token,process.env.JWT_SECRET_PASSENGER);
   } catch (error) {
      console.log('WS: token inválido, conexão recusada');
      ws.close(1008, 'Não autorizado'); // 1008 = violação de política
      return;
   }
   ws.id = decoded.passengerId;

   // erro em uma conexão não derruba o processo
   ws.on('error', (err) => {
      console.error('WS erro:', err.message);
   });


  //  ws.send("Bem vindo ao ws taxi braz");


  ws.on('message', (msg, isBinary) => {
      wss.clients.forEach((client) => {
          if (client.readyState === WebSocket.OPEN) {
              client.send(msg, { binary: isBinary });
          }
      });
  });

  ws.on('close', () => {
      console.log('WS Connection closed');
  });

});

  return wss;
}

export default websocket;
