<?php
declare(strict_types=1);
require dirname(__DIR__).'/config.php';
session_set_cookie_params(['httponly'=>true,'samesite'=>'Lax','secure'=>!empty($_SERVER['HTTPS']),'path'=>'/']);
session_start(); csrf();
set_exception_handler(static function (Throwable $exception): never {
    error_log($exception->getMessage());
    json_out(['error'=>'Erro interno do servidor'], 500);
});
$path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH) ?: '/';
$path=preg_replace('#^/api#','',$path); $method=$_SERVER['REQUEST_METHOD']; $id=null; $clientSection=null; $recordType=null;
if (preg_match('#^/clients/(\d+)/(representatives|interactions|financial|notes)$#',$path,$m)) {$resource='client_section';$id=(int)$m[1];$clientSection=$m[2];}
elseif (preg_match('#^/client-records/(representatives|interactions|financial|notes)/(\d+)$#',$path,$m)) {$resource='client_record';$recordType=$m[1];$id=(int)$m[2];}
elseif (preg_match('#^/(clients|processes|tasks|deadlines|appointments)/(\d+)$#',$path,$m)) {$resource=$m[1];$id=(int)$m[2];}
else {$resource=trim($path,'/');}
if ($resource==='healthz' && $method==='GET') json_out(['status'=>'ok']);
if ($resource==='auth/login' && $method==='POST') {
    $d=body(); validate($d,['email','password']); $ip=$_SERVER['REMOTE_ADDR']??'unknown';
    $recent=q("SELECT COUNT(*) n FROM login_attempts WHERE ip_address=? AND success=0 AND created_at>DATE_SUB(NOW(),INTERVAL 15 MINUTE)",[$ip])->fetch()['n'];
    if ((int)$recent>=5) fail('Muitas tentativas de login',429);
    $u=q("SELECT u.*,r.name role FROM users u JOIN roles r ON r.id=u.role_id WHERE u.email=? AND u.active=1",[$d['email']])->fetch();
    $ok=$u && password_verify((string)$d['password'],$u['password_hash']);
    q("INSERT INTO login_attempts(ip_address,email,success) VALUES(?,?,?)",[$ip,$d['email'],$ok?1:0]);
    if (!$ok) fail('Credenciais inválidas',401);
    session_regenerate_id(true); $_SESSION['user_id']=(int)$u['id']; unset($u['password_hash']); $_SESSION['user']=$u; $_SESSION['csrf']=bin2hex(random_bytes(32)); setcookie('csrf_token', $_SESSION['csrf'], ['httponly'=>false,'samesite'=>'Lax','secure'=>!empty($_SERVER['HTTPS']),'path'=>'/']); audit('login','session',(int)$u['id']); json_out(['id'=>(int)$u['id'],'name'=>$u['name'],'email'=>$u['email'],'role'=>$u['role']]);
}
if ($resource==='auth/logout' && $method==='POST') { require_auth(); $_SESSION=[]; session_destroy(); json_out(['message'=>'Sessão encerrada']); }
if ($resource==='auth/me' && $method==='GET') { $u=require_auth(); json_out(['id'=>(int)$u['id'],'name'=>$u['name'],'email'=>$u['email'],'role'=>$u['role']]); }
if ($resource==='dashboard/summary') {
    require_auth(); $r=[];
    $r['clients_total']=(int)q("SELECT COUNT(*) n FROM clients")->fetch()['n']; $r['clients_active']=(int)q("SELECT COUNT(*) n FROM clients WHERE status='active'")->fetch()['n'];
    $r['processes_total']=(int)q("SELECT COUNT(*) n FROM processes WHERE status<>'archived'")->fetch()['n']; $r['processes_active']=(int)q("SELECT COUNT(*) n FROM processes WHERE status IN ('active','analysis','awaiting_decision')")->fetch()['n'];
    $r['deadlines_open']=(int)q("SELECT COUNT(*) n FROM deadlines WHERE status IN ('pending','in_progress')")->fetch()['n']; $r['deadlines_overdue']=(int)q("SELECT COUNT(*) n FROM deadlines WHERE status='overdue' OR (due_date<CURDATE() AND status IN ('pending','in_progress'))")->fetch()['n'];
    $r['tasks_open']=(int)q("SELECT COUNT(*) n FROM tasks WHERE status NOT IN ('done','cancelled')")->fetch()['n']; $r['appointments_today']=(int)q("SELECT COUNT(*) n FROM appointments WHERE DATE(starts_at)=CURDATE() AND status='scheduled'")->fetch()['n'];
    $r['upcoming_deadlines']=q("SELECT d.*,c.name client_name,p.case_number process_number FROM deadlines d LEFT JOIN clients c ON c.id=d.client_id LEFT JOIN processes p ON p.id=d.process_id WHERE d.due_date>=CURDATE() AND d.status NOT IN ('done','cancelled') ORDER BY d.due_date LIMIT 5")->fetchAll();
    $r['upcoming_appointments']=q("SELECT a.*,c.name client_name,p.case_number process_number FROM appointments a LEFT JOIN clients c ON c.id=a.client_id LEFT JOIN processes p ON p.id=a.process_id WHERE a.starts_at>=NOW() ORDER BY a.starts_at LIMIT 5")->fetchAll(); $r['recent_activity']=[];
    foreach (['upcoming_deadlines','upcoming_appointments'] as $k) $r[$k]=array_map('rowmap',$r[$k]); json_out($r);
}
if (in_array($resource,['clients','processes','tasks','deadlines','appointments'],true)) {
 require_auth(); $tables=['clients'=>'clients','processes'=>'processes','tasks'=>'tasks','deadlines'=>'deadlines','appointments'=>'appointments']; $table=$tables[$resource];
 $enums=['status'=>['active','inactive','pre_registration','analysis','suspended','awaiting_decision','sentence','appeal','agreement','archived','closed','todo','in_progress','waiting','done','cancelled','pending','overdue','scheduled','completed'],'priority'=>['low','normal','high','urgent']];
 if ($method==='GET' && $id!==null && $resource==='clients') {
   $r=q("SELECT x.*,COALESCE(pc.processes_count,0) processes_count FROM clients x LEFT JOIN (SELECT client_id,COUNT(*) processes_count FROM processes WHERE status<>'archived' GROUP BY client_id) pc ON pc.client_id=x.id WHERE x.id=?",[$id])->fetch();
   if(!$r) fail('Cliente não encontrado',404); $r=rowmap($r); $r['processes']=array_map('rowmap',q("SELECT p.*,c.name client_name,(SELECT COUNT(*) FROM deadlines d WHERE d.process_id=p.id) deadlines_count FROM processes p JOIN clients c ON c.id=p.client_id WHERE p.client_id=? ORDER BY p.created_at DESC",[$id])->fetchAll()); $r['tasks']=array_map('rowmap',q("SELECT t.*,c.name client_name,p.case_number process_number FROM tasks t LEFT JOIN clients c ON c.id=t.client_id LEFT JOIN processes p ON p.id=t.process_id WHERE t.client_id=?",[$id])->fetchAll()); $r['deadlines']=array_map('rowmap',q("SELECT d.*,c.name client_name,p.case_number process_number FROM deadlines d LEFT JOIN clients c ON c.id=d.client_id LEFT JOIN processes p ON p.id=t.process_id WHERE d.client_id=?",[$id])->fetchAll());
   foreach(['representatives'=>'client_representatives','interactions'=>'client_interactions','financial'=>'client_financial_entries','notes'=>'client_internal_notes'] as $key=>$table){
     $order=$key==='representatives'?'name ASC':'created_at DESC';
     if($key==='interactions')$order='occurred_at DESC, id DESC';
     $r[$key]=array_map('rowmap',q("SELECT * FROM $table WHERE client_id=? ORDER BY $order",[$id])->fetchAll());
   }
   json_out($r);
 }
 if ($method==='GET' && $id!==null && $resource==='processes') {
   $r=q("SELECT p.*,c.name client_name,u.name responsible_name,(SELECT COUNT(*) FROM deadlines d WHERE d.process_id=p.id) deadlines_count,(SELECT MIN(due_date) FROM deadlines d WHERE d.process_id=p.id AND d.status NOT IN ('done','cancelled')) next_deadline FROM processes p JOIN clients c ON c.id=p.client_id LEFT JOIN users u ON u.id=p.responsible_user_id WHERE p.id=?",[$id])->fetch();
   if(!$r) fail('Processo não encontrado',404); $r=rowmap($r); foreach(['deadlines','tasks','appointments'] as $t) $r[$t]=array_map('rowmap',q("SELECT x.*,c.name client_name,p.case_number process_number FROM $t x LEFT JOIN clients c ON c.id=x.client_id LEFT JOIN processes p ON p.id=x.process_id WHERE x.process_id=?",[$id])->fetchAll()); json_out($r);
 }
 if ($method==='GET' && $id===null) {
   $where=[];$p=[]; if(isset($_GET['status'])){$where[]='x.status=?';$p[]=$_GET['status'];} if(isset($_GET['q'])){$v='%'.$_GET['q'].'%';$searchColumns=['clients'=>['x.name','x.document','x.email'],'processes'=>['x.case_number','x.area','c.name','x.subject'],'tasks'=>['x.title','x.description','c.name','p.case_number'],'deadlines'=>['x.description','c.name','p.case_number'],'appointments'=>['x.title','c.name','p.case_number']][$resource];$where[]='('.implode(' OR ',array_map(static fn(string $column): string => "$column LIKE ?", $searchColumns)).')';$p=array_merge($p,array_fill(0,count($searchColumns),$v));}
   $joins=$resource==='clients'?'LEFT JOIN (SELECT client_id,COUNT(*) processes_count FROM processes WHERE status<>\'archived\' GROUP BY client_id) pc ON pc.client_id=x.id':($resource==='processes'?'JOIN clients c ON c.id=x.client_id':'LEFT JOIN clients c ON c.id=x.client_id LEFT JOIN processes p ON p.id=x.process_id');
   $cols=$resource==='clients'?'x.*,COALESCE(pc.processes_count,0) processes_count':($resource==='processes'?'x.*,c.name client_name,(SELECT COUNT(*) FROM deadlines d WHERE d.process_id=x.id) deadlines_count,(SELECT MIN(due_date) FROM deadlines d WHERE d.process_id=x.id AND d.status NOT IN (\'done\',\'cancelled\')) next_deadline':'x.*,c.name client_name,p.case_number process_number');
   if($resource==='deadlines')$cols='x.*,c.name client_name,p.case_number process_number'; if($resource==='appointments')$cols='x.*,c.name client_name,p.case_number process_number';
   $rows=q("SELECT $cols FROM $table x $joins".($where?' WHERE '.implode(' AND ',$where):'')." ORDER BY x.created_at DESC",$p)->fetchAll(); json_out(array_map('rowmap',$rows));
 }
 if ($method==='DELETE' && $id!==null) { $sql=$resource==='clients' ? "UPDATE clients SET status='inactive' WHERE id=?" : ($resource==='processes' ? "UPDATE processes SET status='archived' WHERE id=?" : "DELETE FROM $table WHERE id=?"); q($sql,[$id]); audit($resource==='clients'?'deactivate':($resource==='processes'?'archive':'delete'),$resource,$id); json_out(['message'=>'Registro atualizado']); }
 if (in_array($method,['POST','PATCH'],true)) {
   $d=body(); $required=['title']; if($resource==='clients')$required=['person_type','name']; elseif($resource==='processes')$required=['case_number','client_id','area']; elseif($resource==='deadlines')$required=['description','due_date']; elseif($resource==='appointments')$required=['title','kind','starts_at'];
   $resourceEnums=$resource==='clients' ? array_merge($enums,['person_type'=>['individual','company']]) : $enums;
   validate($d,$required,$resourceEnums);
   $allowed=['person_type','name','document','email','phone','rg','birth_date','marital_status','profession','whatsapp','zip_code','address','address_number','complement','district','city','state','notes','status','case_number','client_id','responsible_user_id','area','court','venue','jurisdiction','process_type','class_name','subject','opposing_party','opposing_lawyer','priority','amount','distribution_date','confidential','free_justice','title','description','due_date','process_id','kind','starts_at','location','online_url'];
   $d=array_intersect_key($d,array_flip($allowed));
   if($resource==='clients'){
     $current=null;
     if($method==='PATCH'){
       if(!$id)fail('ID inválido',400);
       $current=q("SELECT person_type,document,email,phone FROM clients WHERE id=?",[$id])->fetch();
       if(!$current)fail('Cliente não encontrado',404);
     }
     $personType=(string)($d['person_type'] ?? $current['person_type'] ?? '');
     foreach(['document','email','phone'] as $field){
       if(!array_key_exists($field,$d)) continue;
       if($d[$field]!==null && !is_string($d[$field])) fail("Valor inválido: $field",422);
       $value=trim((string)($d[$field] ?? ''));
       if($value===''){$d[$field]=null;continue;}
       $unchanged=$current && $value===(string)($current[$field] ?? '') &&
         !($field==='document' && $personType!==$current['person_type']);
       if($field==='document'){
         if(!$unchanged && !valid_brazilian_document($value,$personType)) fail($personType==='individual'?'CPF inválido':'CNPJ inválido',422);
         $d[$field]=$unchanged ? $current[$field] : strtoupper($value);
       }elseif($field==='email'){
         if(!$unchanged && (strlen($value)>190 || !filter_var($value,FILTER_VALIDATE_EMAIL))) fail('E-mail inválido',422);
         $d[$field]=$unchanged ? $current[$field] : strtolower($value);
       }else{
         if(!$unchanged && !valid_brazilian_phone($value)) fail('Telefone inválido',422);
         $d[$field]=$unchanged ? $current[$field] : $value;
       }
     }
     if($current && $personType!==$current['person_type'] && !array_key_exists('document',$d) && !empty($current['document']) &&
       !valid_brazilian_document((string)$current['document'],$personType)){
       fail($personType==='individual'?'CPF inválido':'CNPJ inválido',422);
     }
   }
   if($method==='PATCH'){$set=[];$p=[];foreach($d as $k=>$v){$set[]="$k=?";$p[]=$v;}if(!$set)fail('Nenhuma alteração',422);$p[]=$id;q("UPDATE $table SET ".implode(',',$set)." WHERE id=?",$p);}else{$ks=array_keys($d);if(!$ks)fail('Dados inválidos',422);q("INSERT INTO $table (".implode(',',$ks).") VALUES (".implode(',',array_fill(0,count($ks),'?')).")",array_values($d));$id=(int)db()->lastInsertId();}
   audit($method==='POST'?'create':'update',$resource,$id);
   if ($resource==='clients') {
     $r=q("SELECT x.*,COALESCE(pc.processes_count,0) processes_count FROM clients x LEFT JOIN (SELECT client_id,COUNT(*) processes_count FROM processes WHERE status<>'archived' GROUP BY client_id) pc ON pc.client_id=x.id WHERE x.id=?",[$id])->fetch();
   } elseif ($resource==='processes') {
     $r=q("SELECT p.*,c.name client_name,(SELECT COUNT(*) FROM deadlines d WHERE d.process_id=p.id) deadlines_count,(SELECT MIN(due_date) FROM deadlines d WHERE d.process_id=p.id AND d.status NOT IN ('done','cancelled')) next_deadline FROM processes p JOIN clients c ON c.id=p.client_id WHERE p.id=?",[$id])->fetch();
   } else {
     $r=q("SELECT x.*,c.name client_name,p.case_number process_number FROM $table x LEFT JOIN clients c ON c.id=x.client_id LEFT JOIN processes p ON p.id=x.process_id WHERE x.id=?",[$id])->fetch();
   }
   if(!$r)fail('Registro não encontrado',404); json_out(rowmap($r),$method==='POST'?201:200);
 }
}
fail('Rota não encontrada',404);