<?php
require "../app/models/Appointment.php";
require "../app/models/Payment.php";

$page = $_GET['page'] ?? "home";

switch($page){
    case "appointments":
        $title = "My Appointments";
        $view = "../app/views/patient/appointments.php";
        break;

    case "billing":
        $title = "My Billing";
        $view = "../app/views/patient/billing.php";
        break;

    default:
        $title = "Patient Dashboard";
        $view = "../app/views/patient/home.php";
        break;
}

include "../app/layouts/dashboard.php";
