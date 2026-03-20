<?php
require "../../app/models/User.php";

echo json_encode(User::dentistsByBranch($_GET['branch']));
