<?php
require_once __DIR__ . "/../config/DB.php";

class Appointment {

    // All appointments of a patient
    public static function forPatient($id){
        $db = DB::connect();
        $stmt = $db->prepare("
            SELECT 
                a.*,
                u.name AS dentist,
                b.name AS branch
            FROM appointments a
            JOIN users u ON a.dentist_id = u.id
            JOIN branches b ON a.branch_id = b.id
            WHERE a.patient_id = ?
            ORDER BY a.appointment_date DESC
        ");
        $stmt->execute([$id]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    // All appointments of a dentist
    public static function forDentist($id){
        $db = DB::connect();
        $stmt = $db->prepare("
            SELECT 
                a.*,
                u.name AS patient,
                b.name AS branch
            FROM appointments a
            JOIN users u ON a.patient_id = u.id
            JOIN branches b ON a.branch_id = b.id
            WHERE a.dentist_id = ?
            ORDER BY a.appointment_date DESC
        ");
        $stmt->execute([$id]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    // Create appointment (with conflict check)
    public static function create($patient,$dentist,$branch,$date){
        $db = DB::connect();

        // conflict check
        $check = $db->prepare("
            SELECT id FROM appointments
            WHERE dentist_id=? AND appointment_date=?
        ");
        $check->execute([$dentist,$date]);

        if($check->rowCount() > 0){
            die("This slot is already taken.");
        }

        $stmt = $db->prepare("
            INSERT INTO appointments
            (patient_id,dentist_id,branch_id,appointment_date,status)
            VALUES (?,?,?,?, 'pending')
        ");
        return $stmt->execute([$patient,$dentist,$branch,$date]);
    }

    // Admin: all appointments
    public static function all(){
        return DB::connect()->query("
            SELECT 
                a.*,
                p.name AS patient,
                d.name AS dentist,
                b.name AS branch
            FROM appointments a
            JOIN users p ON a.patient_id = p.id
            JOIN users d ON a.dentist_id = d.id
            JOIN branches b ON a.branch_id = b.id
            ORDER BY a.appointment_date DESC
        ")->fetchAll(PDO::FETCH_ASSOC);
    }

    // Dashboard stats
    public static function countUpcoming($patientId){
        $stmt = DB::connect()->prepare("
            SELECT COUNT(*) FROM appointments
            WHERE patient_id=? AND status IN ('pending','confirmed')
        ");
        $stmt->execute([$patientId]);
        return $stmt->fetchColumn();
    }

    public static function countCompleted($patientId){
        $stmt = DB::connect()->prepare("
            SELECT COUNT(*) FROM appointments
            WHERE patient_id=? AND status='completed'
        ");
        $stmt->execute([$patientId]);
        return $stmt->fetchColumn();
    }
    
   public static function updateStatus($id, $status){
    $db = DB::connect();
    $stmt = $db->prepare("UPDATE appointments SET status=? WHERE id=?");
    return $stmt->execute([$status, $id]);
}
}

