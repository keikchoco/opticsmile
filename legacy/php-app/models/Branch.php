<?php
require_once __DIR__ . "/../config/DB.php";

class Branch {
    public static function all(){
        return DB::connect()
            ->query("SELECT * FROM branches")
            ->fetchAll(PDO::FETCH_ASSOC);
    }
}
