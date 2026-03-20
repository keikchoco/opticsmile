<?php
require_once __DIR__ . "/../config/DB.php";

class Dentist {
  public static function byBranch($id){
    return DB::connect()
      ->query("SELECT id,name FROM users WHERE role='dentist' AND branch_id=$id")
      ->fetchAll(PDO::FETCH_ASSOC);
  }
}
