(function(){
  class MiniSocket {
    constructor(){
      this.handlers=new Map();this.callbacks=new Map();this.nextId=1;
      const protocol=location.protocol==='https:'?'wss:':'ws:';
      this.ws=new WebSocket(`${protocol}//${location.host}/ws`);
      this.ws.addEventListener('message',event=>{
        let packet;try{packet=JSON.parse(event.data);}catch(_){return;}
        if(packet.ack!=null){const cb=this.callbacks.get(packet.ack);if(cb){this.callbacks.delete(packet.ack);cb(packet.data);}return;}
        const list=this.handlers.get(packet.event)||[];for(const fn of list)fn(packet.data);
      });
    }
    on(event,fn){const list=this.handlers.get(event)||[];list.push(fn);this.handlers.set(event,list);return this;}
    emit(event,data,callback){
      const packet={event,data};
      if(typeof callback==='function'){const id=this.nextId++;packet.id=id;this.callbacks.set(id,callback);}
      const send=()=>{if(this.ws.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify(packet));else if(this.ws.readyState===WebSocket.CONNECTING)setTimeout(send,25);else if(callback){this.callbacks.delete(packet.id);callback({ok:false,error:'Connection closed.'});}};
      send();return this;
    }
  }
  window.io=function(){return new MiniSocket();};
})();
