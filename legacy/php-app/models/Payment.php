<?php
require_once __DIR__ . "/../config/DB.php";

class Payment {

public static function balance($patient_id){
    $db = DB::connect();
    $stmt = $db->prepare("
        SELECT SUM(s.price) - IFNULL(SUM(p.amount),0) AS balance
        FROM appointments a
        JOIN services s ON a.service_id=s.id
        LEFT JOIN payments p ON a.id=p.appointment_id
        WHERE a.patient_id=?
    ");
    $stmt->execute([$patient_id]);
    return $stmt->fetchColumn() ?? 0;
}

public static function forPatient($id){
    $db = DB::connect();
    $stmt = $db->prepare("
        SELECT p.*, a.appointment_date
        FROM payments p
        JOIN appointments a ON p.appointment_id=a.id
        WHERE a.patient_id=?
    ");
    $stmt->execute([$id]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}
}
