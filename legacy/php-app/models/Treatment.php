<?php
require_once __DIR__ . "/../config/DB.php";

class Treatment {

public static function forPatient($patient_id){
    $db = DB::connect();
    $stmt = $db->prepare("
        SELECT t.*, a.appointment_date, s.name AS service
        FROM treatments t
        JOIN appointments a ON t.appointment_id = a.id
        LEFT JOIN services s ON a.service_id = s.id
        WHERE a.patient_id = ?
        ORDER BY t.created_at DESC
    ");
    $stmt->execute([$patient_id]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}
 public static function forDentist($id){
        $db = DB::connect();
        return $db->query("
            SELECT t.*, u.name AS patient
            FROM treatments t
            JOIN appointments a ON t.appointment_id=a.id
            JOIN users u ON a.patient_id=u.id
            WHERE a.dentist_id=$id
        ")->fetchAll(PDO::FETCH_ASSOC);
    }
}

