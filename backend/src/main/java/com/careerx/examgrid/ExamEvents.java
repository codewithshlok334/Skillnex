package com.careerx.examgrid;

import com.careerx.repository.Store;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** Creator-only invalidation stream. Student answers and scores are never broadcast. */
@Component
public class ExamEvents {
  private record Client(String userId,String testId,SseEmitter emitter,AtomicBoolean dirty,AtomicBoolean heartbeat,AtomicBoolean sending) {}
  private final Set<Client> clients=ConcurrentHashMap.newKeySet();
  private final ThreadPoolExecutor delivery=new ThreadPoolExecutor(2,2,0,TimeUnit.SECONDS,new ArrayBlockingQueue<>(128),r->{Thread t=new Thread(r,"examgrid-events");t.setDaemon(true);return t;},new ThreadPoolExecutor.AbortPolicy());
  private final Store db;
  public ExamEvents(Store db) { this.db=db; }
  public synchronized SseEmitter subscribe(String uid,String testId) {
    if(clients.size()>=128 || clients.stream().filter(c->c.userId().equals(uid)).count()>=4)
      throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"Close an extra live dashboard tab and try again.");
    SseEmitter emitter=new SseEmitter(60_000L);Client client=new Client(uid,testId,emitter,new AtomicBoolean(true),new AtomicBoolean(),new AtomicBoolean());clients.add(client);
    emitter.onCompletion(()->clients.remove(client));emitter.onTimeout(()->{ clients.remove(client);emitter.complete(); });
    emitter.onError(error->clients.remove(client));return emitter;
  }
  public void changed(String testId) {
    Runnable publish=()->clients.stream().filter(c->c.testId().equals(testId)).forEach(c->c.dirty().set(true));
    if(TransactionSynchronizationManager.isSynchronizationActive())
      TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization(){@Override public void afterCommit(){publish.run();}});
    else publish.run();
  }
  private void send(Client client,String event) {
    try { client.emitter().send(SseEmitter.event().name(event).data(Map.of("serverNow",System.currentTimeMillis()))); }
    catch(IOException|IllegalStateException error){clients.remove(client);client.emitter().complete();}
  }
  /** Never let browser backpressure hold a student transaction or the deadline scheduler. */
  @Scheduled(fixedDelay=500)
  public void flush(){
    for(Client client:clients){
      if(client.sending().get())continue;
      boolean update=client.dirty().getAndSet(false),beat=client.heartbeat().getAndSet(false);
      if(!update&&!beat)continue;
      if(!client.sending().compareAndSet(false,true)){if(update)client.dirty().set(true);if(beat)client.heartbeat().set(true);continue;}
      try{delivery.execute(()->{try{send(client,update?"update":"heartbeat");}finally{client.sending().set(false);}});}
      catch(RejectedExecutionException error){client.dirty().set(true);client.sending().set(false);}
    }
  }
  @Scheduled(fixedDelay=15000)
  public void heartbeat() {
    for(Client client:clients) {
      boolean allowed=db.exists("SELECT 1 FROM exam_tests t JOIN app_users u ON u.id=? WHERE t.id=? AND u.banned=FALSE AND (t.creator_id=u.id OR u.role='ADMIN')",client.userId(),client.testId());
      if(!allowed){clients.remove(client);client.emitter().complete();}else client.heartbeat().set(true);
    }
  }
  @PreDestroy void close(){delivery.shutdownNow();for(Client client:clients)client.emitter().complete();clients.clear();}
}
