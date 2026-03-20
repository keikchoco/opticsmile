<?php
session_start();

if(!isset($_SESSION['user'])){
    header("Location: login.php");
    exit;
}

$user = $_SESSION['user'];
$page = $_GET['page'] ?? "home";

// ROLE BASED ROOT
switch($user['role']){
    case "admin":
        $base = "../app/views/admin/";
        break;

    case "staff":
        $base = "../app/views/staff/";
        break;

    case "dentist":
        $base = "../app/views/dentist/";
        break;

    default:
        $base = "../app/views/patient/";
}

// DEFAULT HOME
$view = $base . $page . ".php";

// FALLBACK
if(!file_exists($view)){
    $view = $base . "home.php";
}

include "../app/layouts/dashboard.php";
