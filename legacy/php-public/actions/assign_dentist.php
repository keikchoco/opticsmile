<?php
require "../../app/config/DB.php";
require "../../app/models/Appointment.php";

$db = DB::connect();
$stmt = $db->prepare("UPDATE appointments SET dentist_id=? WHERE id=?");
$stmt->execute([$_POST['dentist_id'], $_POST['id']]);

header("Location: ../dashboard.php?page=appointments");
