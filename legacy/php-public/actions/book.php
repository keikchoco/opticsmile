<?php
session_start();
require "../../app/models/Appointment.php";

$user = $_SESSION['user'];

Appointment::create(
    $user['id'],
    $_POST['dentist'],
    $_POST['branch'],
    $_POST['date']
);

header("Location: ../dashboard.php?page=appointments");
