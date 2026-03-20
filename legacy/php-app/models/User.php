<?php
require_once __DIR__ . "/../config/DB.php";

class User {

    public static function login($email,$password){
        $db = DB::connect();

        $stmt = $db->prepare("SELECT * FROM users WHERE email=? LIMIT 1");
        $stmt->execute([$email]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if(!$user) return false;

        if(!password_verify($password, $user['password'])){
            return false;
        }

        return $user;
    }



    public static function register($name,$email,$password,$role,$branch,$phone){
        $hash = password_hash($password,PASSWORD_DEFAULT);
        return DB::connect()
            ->prepare("INSERT INTO users (name,email,password,role,branch_id,phone)
                       VALUES (?,?,?,?,?,?)")
            ->execute([$name,$email,$hash,$role,$branch,$phone]);
    }

    public static function dentistsByBranch($branch_id){
    $db = DB::connect();
    $stmt = $db->prepare("
        SELECT id, name 
        FROM users 
        WHERE role='dentist' AND branch_id=?
    ");
    $stmt->execute([$branch_id]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}
public static function allPatients(){
    $db = DB::connect();
    $stmt = $db->query("SELECT * FROM users WHERE role='patient'");
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}
public static function allDentists(){
    $db = DB::connect();
    $stmt = $db->query("SELECT * FROM users WHERE role='dentist'");
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}


}
