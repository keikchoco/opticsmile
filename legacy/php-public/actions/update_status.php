<?php
require "../../app/config/DB.php";
require "../../app/models/Appointment.php";

Appointment::updateStatus($_GET['id'], $_GET['status']);
header("Location: ../dashboard.php?page=appointments");
